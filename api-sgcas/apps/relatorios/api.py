"""Indicadores do painel e relatórios de ações itinerantes."""
from django.db.models import Count, IntegerField, OuterRef, Subquery
from django.db.models.functions import Coalesce
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.atendimentos.duplicidade import inicio_do_mes
from apps.atendimentos.models import AcaoItinerante, BeneficioEventual, Caso, SenhaDaFila
from apps.cidadaos.models import Cidadao
from apps.contas.escopo import resolver_filtro
from apps.contas.permissoes import PodeConsultar, Supervisao


@api_view(['GET'])
@permission_classes([PodeConsultar])
def painel(request):
    """
    Números da primeira tela.

    Casos e fila são operacionais: respeitam o escopo por unidade, então cada
    equipe vê o próprio movimento. Cidadãos, não — o cadastro é municipal, e o
    total da rede é o número que faz sentido ali. A fila é a do dia, e o período
    dos benefícios é o mês corrente, o mesmo da regra de repetição dos auxílios.
    """
    escopo = resolver_filtro(request.user, request.query_params.get('unidade'))
    casos = Caso.vigentes.filter(**escopo)

    por_situacao = dict(
        casos.values_list('situacao').annotate(total=Count('id')).values_list('situacao', 'total')
    )

    return Response({
        'casosTotal': casos.count(),
        'casosEmTriagem': por_situacao.get(Caso.Situacao.EM_TRIAGEM, 0),
        'casosEmAtendimento': por_situacao.get(Caso.Situacao.EM_ATENDIMENTO, 0),
        'casosConcluidos': por_situacao.get(Caso.Situacao.CONCLUIDO, 0),
        'casosEncaminhados': por_situacao.get(Caso.Situacao.ENCAMINHADO, 0),
        'filaAguardando': SenhaDaFila.aguardando_do_dia().filter(**escopo).count(),
        'cidadaosTotal': Cidadao.vigentes.count(),
        'beneficiosNoPeriodo': BeneficioEventual.vigentes.filter(
            criado_em__gte=inicio_do_mes(), **escopo,
        ).count(),
    })


def _quantos_da_acao(consulta):
    """Quantos registros vigentes de `consulta` estão ligados a cada ação, numa subconsulta só."""
    contagem = (
        consulta.filter(acao_itinerante=OuterRef('pk'))
        .order_by()
        .values('acao_itinerante')
        .annotate(total=Count('pk'))
        .values('total')
    )
    return Coalesce(Subquery(contagem, output_field=IntegerField()), 0)


@api_view(['GET'])
@permission_classes([Supervisao])
def acoes_itinerantes(request):
    """
    Balanço das ações em campo — o relatório do mutirão.

    Os números vêm da contagem dos vínculos, não de um total digitado: é o que
    permite auditar de volta até o registro individual, que é o que prestação
    de contas exige. São os mesmos de `AcaoItinerante.balanco()`, contados na
    própria consulta da lista, e não três consultas por ação.

    Como a lista de ações, respeita o escopo: o coordenador vê as da unidade dele.
    """
    escopo = resolver_filtro(request.user, request.query_params.get('unidade'))
    acoes = (
        AcaoItinerante.vigentes.filter(**escopo)
        .select_related('unidade', 'responsavel')
        .annotate(
            total_cidadaos=_quantos_da_acao(Cidadao.vigentes.all()),
            total_casos=_quantos_da_acao(Caso.vigentes.all()),
            total_beneficios=_quantos_da_acao(BeneficioEventual.vigentes.all()),
        )
    )
    return Response([
        {
            'id': acao.id,
            'titulo': acao.titulo,
            'local': acao.local,
            'data': acao.data,
            'unidade': acao.unidade.nome,
            'responsavel': acao.responsavel.nome,
            'cidadaos_cadastrados': acao.total_cidadaos,
            'casos_abertos_vinculados': acao.total_casos,
            'beneficios_vinculados': acao.total_beneficios,
            'participantes': acao.participantes,
            'cidadaos_atendidos': acao.cidadaos_atendidos,
            'beneficios_concedidos': acao.beneficios_concedidos,
            'casos_abertos': acao.casos_abertos,
            'concluida': acao.concluida,
        }
        for acao in acoes
    ])
