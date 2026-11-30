"""
Lista e números dos acompanhamentos, relatórios e histórico de pedidos.

A lista de casos parava nos 100 mais recentes e os números da tela eram contados
sobre ela: passados 100 casos, os cartões mentiam e um caso antigo não tinha
como ser achado. Agora a lista anda por páginas, busca por nome ou protocolo, e
os totais vêm de `/api/cases/resumo`, contados no banco.
"""
import uuid
from datetime import timedelta

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.atendimentos.duplicidade import inicio_do_mes
from apps.atendimentos.models import AcaoItinerante, BeneficioEventual, Caso
from apps.cidadaos.models import Cidadao
from apps.contas.models import PedidoDeAcesso
from testes.base import CenarioBase


def _pessoa(nome):
    agora = timezone.now()
    return Cidadao.objects.create(id=str(uuid.uuid4()), nome=nome, criado_em=agora, atualizado_em=agora)


def _caso(cidadao, unidade, protocolo, situacao=Caso.Situacao.EM_TRIAGEM, ha_minutos=0, acao=None):
    quando = timezone.now() - timedelta(minutes=ha_minutos)
    return Caso.objects.create(
        id=str(uuid.uuid4()), protocolo=protocolo, cidadao=cidadao, unidade=unidade,
        situacao=situacao, acao_itinerante=acao,
        aberto_em=quando, criado_em=quando, atualizado_em=quando,
    )


def _acao(cenario, unidade, titulo):
    agora = timezone.now()
    return AcaoItinerante.objects.create(
        id=str(uuid.uuid4()), titulo=titulo, local='Comunidade Vila Nova', data=agora,
        responsavel=cenario.coordenador, unidade=unidade, criada_em=agora, atualizada_em=agora,
    )


class ListaDeCasos(CenarioBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        joao = _pessoa('João da Silva')
        maria = _pessoa('Maria Conceição')
        # Do mais novo (0) para o mais antigo (4), na unidade da recepcionista.
        _caso(joao, cls.sul, 'CRAS-S-0001', Caso.Situacao.EM_TRIAGEM, ha_minutos=0)
        _caso(maria, cls.sul, 'CRAS-S-0002', Caso.Situacao.EM_ATENDIMENTO, ha_minutos=1)
        _caso(maria, cls.sul, 'CRAS-S-0003', Caso.Situacao.CONCLUIDO, ha_minutos=2)
        _caso(joao, cls.sul, 'CRAS-S-0004', Caso.Situacao.ENCAMINHADO, ha_minutos=3)
        _caso(cls.cidadao, cls.sul, 'CRAS-S-0005', Caso.Situacao.CANCELADO, ha_minutos=4)
        # De outra unidade: a recepcionista do Sul não vê.
        _caso(joao, cls.centro, 'CRAS-C-0001', Caso.Situacao.EM_TRIAGEM)

    def lista(self, operador=None, **filtros):
        resposta = self.como(operador or self.recepcionista).get('/api/cases/', filtros)
        self.assertEqual(resposta.status_code, 200, resposta.content)
        return [caso['protocolo'] for caso in resposta.json()]

    def resumo(self, operador=None, **filtros):
        resposta = self.como(operador or self.recepcionista).get('/api/cases/resumo', filtros)
        self.assertEqual(resposta.status_code, 200, resposta.content)
        return resposta.json()

    def test_sem_parametros_continua_como_antes(self):
        self.assertEqual(
            self.lista(),
            ['CRAS-S-0001', 'CRAS-S-0002', 'CRAS-S-0003', 'CRAS-S-0004', 'CRAS-S-0005'],
        )

    def test_paginas_percorrem_tudo_sem_repetir(self):
        primeira = self.lista(limite=2)
        segunda = self.lista(limite=2, deslocamento=2)
        terceira = self.lista(limite=2, deslocamento=4)
        self.assertEqual(primeira, ['CRAS-S-0001', 'CRAS-S-0002'])
        self.assertEqual(segunda, ['CRAS-S-0003', 'CRAS-S-0004'])
        self.assertEqual(terceira, ['CRAS-S-0005'])

    def test_parametros_invalidos_usam_o_padrao(self):
        self.assertEqual(len(self.lista(limite='abc', deslocamento='-3')), 5)
        self.assertEqual(len(self.lista(limite=0)), 1)

    def test_busca_pelo_nome_sem_acento_e_fora_de_ordem(self):
        self.assertEqual(self.lista(busca='conceicao maria'), ['CRAS-S-0002', 'CRAS-S-0003'])

    def test_busca_por_parte_do_protocolo(self):
        self.assertEqual(self.lista(busca='0004'), ['CRAS-S-0004'])

    def test_busca_respeita_a_unidade(self):
        # O caso do Centro também é do João, mas não é da unidade da recepcionista.
        self.assertEqual(self.lista(busca='joao'), ['CRAS-S-0001', 'CRAS-S-0004'])

    def test_resumo_conta_tudo_por_situacao(self):
        resumo = self.resumo()
        self.assertEqual(resumo['total'], 5)
        self.assertEqual(resumo['por_situacao'], {
            'EM_TRIAGEM': 1, 'EM_ATENDIMENTO': 1, 'CONCLUIDO': 1, 'ENCAMINHADO': 1, 'CANCELADO': 1,
        })
        # Concluído e cancelado terminaram; o encaminhado segue em acompanhamento.
        self.assertEqual(resumo['em_acompanhamento'], 3)

    def test_resumo_ignora_o_filtro_de_situacao(self):
        self.assertEqual(self.resumo(situacao='CONCLUIDO')['total'], 5)

    def test_resumo_segue_a_busca(self):
        resumo = self.resumo(busca='maria')
        self.assertEqual(resumo['total'], 2)
        self.assertEqual(resumo['por_situacao']['EM_ATENDIMENTO'], 1)

    def test_resumo_passa_de_cem(self):
        pessoa = _pessoa('Pessoa Repetida')
        for numero in range(120):
            _caso(pessoa, self.sul, f'LOTE-{numero:03d}', ha_minutos=10 + numero)
        self.assertEqual(self.resumo()['total'], 125)
        self.assertEqual(len(self.lista()), 100)
        self.assertEqual(len(self.lista(limite=200)), 125)

    def test_admin_ve_as_duas_unidades_no_resumo(self):
        self.assertEqual(self.resumo(self.admin)['total'], 6)


class AcaoDoCasoSemConsultaPorLinha(CenarioBase):
    def protocolos_e_consultas(self):
        with CaptureQueriesContext(connection) as consultas:
            resposta = self.como(self.recepcionista).get('/api/cases/')
        self.assertEqual(resposta.status_code, 200)
        return resposta.json(), len(consultas)

    def test_mais_casos_de_acao_nao_aumentam_as_consultas(self):
        acao = _acao(self, self.sul, 'Mutirão da Vila Nova')
        _caso(self.cidadao, self.sul, 'A-1', acao=acao)
        _, com_um = self.protocolos_e_consultas()
        for numero in range(2, 7):
            _caso(self.cidadao, self.sul, f'A-{numero}', acao=acao)
        casos, com_seis = self.protocolos_e_consultas()
        self.assertEqual(len(casos), 6)
        self.assertEqual(com_um, com_seis)
        self.assertEqual({c['acao_itinerante_titulo'] for c in casos}, {'Mutirão da Vila Nova'})
        self.assertEqual({c['acao_itinerante_local'] for c in casos}, {'Comunidade Vila Nova'})

    def test_acao_excluida_nao_aparece_no_caso(self):
        acao = _acao(self, self.sul, 'Ação cancelada')
        _caso(self.cidadao, self.sul, 'A-X', acao=acao)
        AcaoItinerante.objects.filter(pk=acao.pk).update(excluida_em=timezone.now())
        casos, _ = self.protocolos_e_consultas()
        self.assertIsNone(casos[0]['acao_itinerante_titulo'])
        self.assertIsNone(casos[0]['acao_itinerante_local'])
        self.assertEqual(casos[0]['acao_itinerante'], acao.id)


class RelatorioDasAcoes(CenarioBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.acao_do_sul = _acao(cls, cls.sul, 'Mutirão do Sul')
        cls.acao_do_centro = _acao(cls, cls.centro, 'Mutirão do Centro')
        _caso(cls.cidadao, cls.sul, 'S-1', acao=cls.acao_do_sul)
        _caso(cls.cidadao, cls.sul, 'S-2', acao=cls.acao_do_sul)
        removido = _caso(cls.cidadao, cls.sul, 'S-3', acao=cls.acao_do_sul)
        Caso.objects.filter(pk=removido.pk).update(excluido_em=timezone.now())
        Cidadao.objects.filter(pk=cls.cidadao.pk).update(acao_itinerante=cls.acao_do_sul)

    def relatorio(self, operador):
        resposta = self.como(operador).get('/api/reports/acoes-itinerantes')
        self.assertEqual(resposta.status_code, 200, resposta.content)
        return {linha['titulo']: linha for linha in resposta.json()}

    def test_coordenador_ve_so_a_propria_unidade(self):
        self.assertEqual(set(self.relatorio(self.coordenador)), {'Mutirão do Sul'})

    def test_admin_ve_todas(self):
        self.assertEqual(set(self.relatorio(self.admin)), {'Mutirão do Sul', 'Mutirão do Centro'})

    def test_numeros_iguais_ao_balanco_da_acao(self):
        linha = self.relatorio(self.admin)['Mutirão do Sul']
        balanco = self.acao_do_sul.balanco()
        for chave, valor in balanco.items():
            self.assertEqual(linha[chave], valor, chave)
        self.assertEqual(linha['casos_abertos_vinculados'], 2)
        self.assertEqual(linha['cidadaos_cadastrados'], 1)
        self.assertEqual(self.relatorio(self.admin)['Mutirão do Centro']['casos_abertos_vinculados'], 0)


class PainelDoRelatorio(CenarioBase):
    def beneficio(self, criado_em):
        BeneficioEventual.objects.create(
            id=str(uuid.uuid4()), cidadao=self.cidadao, nome_da_pessoa=self.cidadao.nome,
            tipo='SITUACAO_VULNERABILIDADE_TEMPORARIA', registrado_por=self.recepcionista,
            unidade=self.sul, criado_em=criado_em, atualizado_em=criado_em,
        )

    def test_beneficios_no_periodo_sao_os_do_mes(self):
        self.beneficio(timezone.now())
        self.beneficio(inicio_do_mes() - timedelta(seconds=1))
        resposta = self.como(self.recepcionista).get('/api/reports/dashboard')
        self.assertEqual(resposta.status_code, 200, resposta.content)
        self.assertEqual(resposta.json()['beneficiosNoPeriodo'], 1)


class HistoricoDePedidos(CenarioBase):
    def test_mais_recentes_primeiro(self):
        agora = timezone.now()
        for dias, nome in ((3, 'Antigo'), (0, 'Novo'), (1, 'Do meio')):
            PedidoDeAcesso.objects.create(
                id=str(uuid.uuid4()), keycloak_id=f'kc-{nome}', email=f'{dias}@teste.local',
                nome=nome, pedido_em=agora - timedelta(days=dias),
            )
        resposta = self.como(self.admin).get('/api/access-requests/historico')
        self.assertEqual(resposta.status_code, 200, resposta.content)
        self.assertEqual([p['nome'] for p in resposta.json()], ['Novo', 'Do meio', 'Antigo'])
