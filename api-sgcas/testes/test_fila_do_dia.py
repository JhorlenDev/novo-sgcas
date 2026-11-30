"""
A fila é a do dia.

A numeração das senhas recomeça toda manhã. Uma senha de ontem que ninguém chamou
ficava na fila para sempre: aparecia ao lado da senha de mesmo número de hoje,
entrava nos contadores e era a primeira a ser chamada, embora a pessoa já tivesse
ido embora. A fila, a chamada e os contadores agora olham só as senhas de hoje.
"""
import uuid
from datetime import timedelta

from django.utils import timezone

from apps.atendimentos.models import SenhaDaFila
from testes.base import CenarioBase


class FilaDoDia(CenarioBase):
    def senha(self, numero, criada_em, prioridade='NORMAL'):
        return SenhaDaFila.objects.create(
            id=str(uuid.uuid4()), senha=f'NR{numero:03d}', cidadao=self.cidadao, unidade=self.sul,
            prioridade=prioridade, criado_em=criada_em, atualizado_em=criada_em,
        )

    def setUp(self):
        inicio_de_hoje = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        # A de ontem é urgente e mais antiga: se contasse, seria a primeira chamada.
        self.de_ontem = self.senha(1, inicio_de_hoje - timedelta(hours=3), prioridade='URGENTE')
        self.de_hoje = self.senha(1, timezone.now())

    def test_fila_mostra_so_as_de_hoje(self):
        resposta = self.como(self.recepcionista).get('/api/queues/')
        self.assertEqual(resposta.status_code, 200, resposta.content)
        self.assertEqual([s['id'] for s in resposta.json()], [self.de_hoje.id])

    def test_chamar_proximo_chama_a_de_hoje(self):
        resposta = self.como(self.coordenador).post('/api/queues/chamar-proximo')
        self.assertEqual(resposta.status_code, 200, resposta.content)
        self.assertEqual(resposta.json()['senha']['id'], self.de_hoje.id)
        self.de_ontem.refresh_from_db()
        self.assertEqual(self.de_ontem.situacao, SenhaDaFila.Situacao.AGUARDANDO)

    def test_so_a_de_ontem_e_ninguem_aguardando(self):
        SenhaDaFila.objects.filter(pk=self.de_hoje.pk).delete()
        resposta = self.como(self.coordenador).post('/api/queues/chamar-proximo')
        self.assertEqual(resposta.status_code, 404, resposta.content)

    def test_contadores_contam_so_as_de_hoje(self):
        painel = self.como(self.coordenador).get('/api/queues/painel').json()
        self.assertEqual(painel['aguardando_na_fila'], 1)

        detalhes = self.como(self.coordenador).get('/api/queues/painel/aguardando_na_fila').json()
        self.assertEqual([s['id'] for s in detalhes['registros']], [self.de_hoje.id])

        recepcao = self.como(self.recepcionista).get('/api/reception/painel').json()
        self.assertEqual(recepcao['aguardando_na_fila'], 1)

        relatorio = self.como(self.recepcionista).get('/api/reports/dashboard').json()
        self.assertEqual(relatorio['filaAguardando'], 1)
