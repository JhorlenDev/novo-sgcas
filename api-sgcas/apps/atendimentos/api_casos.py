"""Casos: consulta, observação, encaminhamento e conclusão do atendimento."""
from __future__ import annotations


from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.atendimentos import encaminhamentos
from apps.atendimentos.relato import acrescentar_ao_relato as _acrescentar_ao_relato
from apps.atendimentos.models import (
    Caso,
    SenhaDaFila,
)
from apps.atendimentos.serializers import (
    CasoSerializer,
    ConclusaoSerializer,
    EncaminhamentoSerializer,
    NovoEncaminhamentoSerializer,
    ObservacaoDoCasoSerializer,
)
from apps.comum import busca
from apps.institucional.models import Unidade
from apps.contas.escopo import pode_acessar_unidade, resolver_filtro
from apps.contas.permissoes import EquipeDeAtendimento, PodeConsultar


def _caso_encerrado(caso):
    """Resposta 409 se o caso já foi encerrado; `None` se ainda pode mudar de estado."""
    if caso.situacao not in Caso.ENCERRADAS:
        return None
    rotulo = dict(Caso.Situacao.choices).get(caso.situacao, caso.situacao)
    return Response(
        {'detalhe': f'Este caso já foi encerrado ({rotulo}).'},
        status=status.HTTP_409_CONFLICT,
    )


LIMITE_PADRAO = 100
LIMITE_MAXIMO = 200


def _inteiro(texto: str | None, padrao: int, minimo: int, maximo: int | None = None) -> int:
    try:
        valor = int(texto) if texto not in (None, '') else padrao
    except ValueError:
        valor = padrao
    valor = max(minimo, valor)
    return min(valor, maximo) if maximo is not None else valor


def _casos_filtrados(request, com_situacao: bool = True):
    """
    Os casos que o operador enxerga, com os filtros da tela.

    `busca` acha pelo nome do cidadão (sem acento e em qualquer ordem, como a
    busca de cidadão) ou por parte do protocolo.
    """
    escopo = resolver_filtro(request.user, request.query_params.get('unidade'))
    consulta = Caso.vigentes.filter(**escopo)

    situacao = request.query_params.get('situacao')
    if com_situacao and situacao:
        consulta = consulta.filter(situacao=situacao)

    origem = request.query_params.get('origem')
    if origem == 'sede':
        consulta = consulta.filter(acao_itinerante__isnull=True)
    elif origem == 'itinerante':
        consulta = consulta.filter(acao_itinerante__isnull=False)

    acao_itinerante = request.query_params.get('acao_itinerante')
    if acao_itinerante:
        consulta = consulta.filter(acao_itinerante_id=acao_itinerante)

    cidadao = request.query_params.get('cidadao')
    if cidadao:
        consulta = consulta.filter(cidadao_id=cidadao)

    termo = (request.query_params.get('busca') or '').strip()
    if termo:
        consulta = busca.filtrar_por_nome(
            consulta, 'cidadao__nome', termo, ou=Q(protocolo__icontains=termo),
        )

    return consulta


@api_view(['GET'])
@permission_classes([PodeConsultar])
def casos(request):
    """
    Os casos, do mais recente para o mais antigo, uma página por vez.

    `limite` (padrão 100, no máximo 200) e `deslocamento` percorrem a lista
    inteira; antes ela parava nos 100 mais recentes, e um caso mais antigo não
    tinha como ser achado. Os totais estão em `resumo`.
    """
    limite = _inteiro(request.query_params.get('limite'), LIMITE_PADRAO, 1, LIMITE_MAXIMO)
    deslocamento = _inteiro(request.query_params.get('deslocamento'), 0, 0)
    consulta = (
        _casos_filtrados(request)
        .select_related('cidadao', 'unidade', 'tecnico', 'servico', 'acao_itinerante')
        # O `id` desempata casos abertos no mesmo instante: sem ele, a mesma linha
        # podia aparecer em duas páginas e outra em nenhuma.
        .order_by('-aberto_em', '-id')
    )
    return Response(CasoSerializer(consulta[deslocamento:deslocamento + limite], many=True).data)


@api_view(['GET'])
@permission_classes([PodeConsultar])
def resumo_dos_casos(request):
    """
    Quantos casos há, por situação, com os mesmos filtros da lista.

    Os números da tela eram contados no navegador sobre os 100 casos que a lista
    trazia, e passavam a mentir assim que a unidade tinha mais que isso. O filtro
    de situação não entra aqui, para os cartões mostrarem a divisão inteira; o
    total de uma situação é o dela em `por_situacao`. `em_acompanhamento` são os
    que não terminaram, como no painel do atendente.
    """
    por_situacao = dict(
        _casos_filtrados(request, com_situacao=False)
        .order_by()
        .values_list('situacao')
        .annotate(total=Count('id'))
        .values_list('situacao', 'total')
    )
    total = sum(por_situacao.values())
    return Response({
        'total': total,
        'por_situacao': {situacao: por_situacao.get(situacao, 0) for situacao in Caso.Situacao.values},
        'em_acompanhamento': total - sum(por_situacao.get(s, 0) for s in Caso.ENCERRADAS),
    })


@api_view(['POST'])
@permission_classes([EquipeDeAtendimento])
@transaction.atomic
def encaminhar(request, caso_id: str):
    """
    Encaminha o caso, com a ficha, para outra unidade da rede ou para um serviço
    externo.

    Encaminhar para dentro da rede muda a unidade do caso e avisa a unidade de
    destino: sem isso o encaminhamento seria um bilhete que ninguém do outro lado
    leria — que é o problema que ele deveria resolver. A ficha leva o que a
    origem sabia (o que a pessoa pediu, o que recebeu, o relato) e o que o
    técnico acrescentou. Ver `apps.atendimentos.encaminhamentos`.
    """
    dados = NovoEncaminhamentoSerializer(data=request.data)
    dados.is_valid(raise_exception=True)
    d = dados.validated_data

    # Trava a linha: o estado é lido e depois alterado, e duas requisições
    # simultâneas leriam o mesmo estado.
    caso = Caso.vigentes.select_for_update().filter(id=caso_id).first()
    if caso is None:
        return Response({'detalhe': 'Caso não encontrado'}, status=status.HTTP_404_NOT_FOUND)
    if not pode_acessar_unidade(request.user, caso.unidade_id):
        return Response({'detalhe': 'Caso de outra unidade'}, status=status.HTTP_403_FORBIDDEN)
    if (encerrado := _caso_encerrado(caso)) is not None:
        return encerrado

    destino_id = (d.get('unidade_destino_id') or '').strip() or None
    destino = Unidade.ativas.filter(id=destino_id).first() if destino_id else None
    if destino_id and destino is None:
        return Response({'unidade_destino_id': 'Unidade não encontrada'},
                        status=status.HTTP_400_BAD_REQUEST)

    agora = timezone.now()
    try:
        encaminhamento = encaminhamentos.criar(
            caso=caso, operador=request.user, destino=destino,
            destino_externo=(d.get('destino_externo') or '').strip(), dados=d, agora=agora,
        )
    except encaminhamentos.EncaminhamentoInvalido as erro:
        return Response(erro.corpo, status=erro.status)

    SenhaDaFila.objects.filter(
        cidadao_id=caso.cidadao_id,
        atendido_por=request.user,
        situacao=SenhaDaFila.Situacao.EM_ATENDIMENTO,
    ).update(situacao=SenhaDaFila.Situacao.ATENDIDO, finalizado_em=agora, atualizado_em=agora)

    return Response(EncaminhamentoSerializer(encaminhamento).data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([EquipeDeAtendimento])
@transaction.atomic
def anotar_caso(request, caso_id: str):
    """Registra observação de atendimento sem encerrar o caso."""
    dados = ObservacaoDoCasoSerializer(data=request.data)
    dados.is_valid(raise_exception=True)

    caso = Caso.vigentes.filter(id=caso_id).first()
    if caso is None:
        return Response({'detalhe': 'Caso não encontrado'}, status=status.HTTP_404_NOT_FOUND)
    if not pode_acessar_unidade(request.user, caso.unidade_id):
        return Response({'detalhe': 'Caso de outra unidade'}, status=status.HTTP_403_FORBIDDEN)

    observacao = dados.validated_data['observacao'].strip()
    agora = timezone.now()
    _acrescentar_ao_relato(caso, request.user, agora, observacao)
    caso.tecnico = request.user
    caso.atualizado_em = agora
    caso.save(update_fields=['descricao', 'tecnico', 'atualizado_em'])

    return Response(CasoSerializer(caso).data)


@api_view(['POST'])
@permission_classes([EquipeDeAtendimento])
@transaction.atomic
def concluir(request, caso_id: str):
    """
    Encerra o atendimento e libera a senha da fila.

    Fechar o caso sem fechar a senha deixaria a pessoa marcada como "em
    atendimento" para sempre, e a fila do dia seguinte começaria suja.
    """
    dados = ConclusaoSerializer(data=request.data)
    dados.is_valid(raise_exception=True)

    # Trava a linha: sem isso duas conclusões simultâneas passam pela checagem
    # de estado juntas e as duas concluem.
    caso = Caso.vigentes.select_for_update().filter(id=caso_id).first()
    if caso is None:
        return Response({'detalhe': 'Caso não encontrado'}, status=status.HTTP_404_NOT_FOUND)
    if not pode_acessar_unidade(request.user, caso.unidade_id):
        return Response({'detalhe': 'Caso de outra unidade'}, status=status.HTTP_403_FORBIDDEN)
    # Reconcluir reescreveria o fechamento, duplicaria a conclusão no relato e
    # liberaria a senha EM_ATENDIMENTO que a mesma pessoa tenha hoje na unidade.
    if (encerrado := _caso_encerrado(caso)) is not None:
        return encerrado

    agora = timezone.now()
    caso.situacao = dados.validated_data['situacao']
    # O relato final entra no histórico, não no lugar dele: substituir apagava a
    # observação da recepção e toda a evolução anotada durante o atendimento.
    _acrescentar_ao_relato(
        caso, request.user, agora,
        f'{Caso.Situacao(caso.situacao).label}. {dados.validated_data["relato"]}',
    )
    caso.tecnico = request.user
    caso.fechado_em = agora
    caso.atualizado_em = agora
    caso.save(update_fields=['situacao', 'descricao', 'tecnico', 'fechado_em', 'atualizado_em'])

    SenhaDaFila.objects.filter(
        cidadao_id=caso.cidadao_id, unidade_id=caso.unidade_id,
        situacao=SenhaDaFila.Situacao.EM_ATENDIMENTO,
    ).update(situacao=SenhaDaFila.Situacao.ATENDIDO, finalizado_em=agora, atualizado_em=agora)

    # Se este caso chegou por encaminhamento, ele termina com o caso — e a unidade
    # que o enviou é avisada.
    encaminhamentos.ao_concluir_caso(caso, request.user, dados.validated_data['relato'], agora)

    return Response(CasoSerializer(caso).data)
