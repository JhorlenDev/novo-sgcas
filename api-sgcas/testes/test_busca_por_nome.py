"""
Busca do cidadão pelo nome, como se digita no balcão.

Ninguém digita o acento nem o nome inteiro: "joao silva" precisa achar "João da
Silva". Comparar a coluna com `icontains` falhava no acento, na palavra do meio e,
em banco criado com o idioma C, na maiúscula acentuada. O atendente que não acha
a pessoa a cadastra de novo — a duplicidade que a busca existe para evitar.
"""
import uuid

from django.test import SimpleTestCase
from django.utils import timezone

from apps.cidadaos.models import Cidadao
from apps.comum import busca
from testes.base import CenarioBase


def _pessoa(nome):
    agora = timezone.now()
    return Cidadao.objects.create(id=str(uuid.uuid4()), nome=nome, criado_em=agora, atualizado_em=agora)


class NormalizacaoDoTermo(SimpleTestCase):
    def test_tabelas_de_acento_do_mesmo_tamanho(self):
        # `translate` troca caractere por caractere: tamanhos diferentes trocariam
        # cada letra pela vizinha errada.
        self.assertEqual(len(busca.COM_ACENTO), len(busca.SEM_ACENTO))

    def test_cada_letra_acentuada_vira_a_mesma_letra_que_em_python(self):
        # O banco tira o acento com a tabela; o termo, com `normalizar`. Se os dois
        # discordarem numa letra, quem tem essa letra no nome nunca é achado.
        for com, sem in zip(busca.COM_ACENTO, busca.SEM_ACENTO, strict=True):
            self.assertEqual(busca.normalizar(com), sem.lower(), com)

    def test_palavras_sem_acento_espaco_nem_maiuscula(self):
        self.assertEqual(busca.palavras('  JOÃO   da Sílva '), ['joao', 'da', 'silva'])
        self.assertEqual(busca.palavras('   '), [])


class BuscaPorNome(CenarioBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        _pessoa('João da Silva')
        _pessoa('JOSÉ ÁLVARO NUNES')
        _pessoa('Maria da Conceição')
        _pessoa('Mariana Souza')

    def buscar(self, termo):
        resposta = self.como(self.recepcionista).get('/api/citizens/', {'busca': termo})
        self.assertEqual(resposta.status_code, 200, resposta.content)
        return [item['nome'] for item in resposta.json()]

    def test_sem_acento_acha_o_nome_com_acento(self):
        self.assertEqual(self.buscar('joao'), ['João da Silva'])
        self.assertEqual(self.buscar('conceicao'), ['Maria da Conceição'])

    def test_com_acento_acha_do_mesmo_jeito(self):
        self.assertEqual(self.buscar('João'), ['João da Silva'])

    def test_maiuscula_acentuada_no_nome_ou_no_termo(self):
        self.assertEqual(self.buscar('jose alvaro'), ['JOSÉ ÁLVARO NUNES'])
        self.assertEqual(self.buscar('ÁLVARO'), ['JOSÉ ÁLVARO NUNES'])

    def test_palavras_em_qualquer_ordem_e_pulando_a_do_meio(self):
        self.assertEqual(self.buscar('joao silva'), ['João da Silva'])
        self.assertEqual(self.buscar('silva joao'), ['João da Silva'])

    def test_todas_as_palavras_precisam_estar_no_nome(self):
        self.assertEqual(self.buscar('joao pereira'), [])

    def test_parte_da_palavra_continua_valendo(self):
        # A ordem entre os dois depende do idioma em que o banco foi criado.
        self.assertCountEqual(self.buscar('mari'), ['Maria da Conceição', 'Mariana Souza'])

    def test_busca_por_documento_continua_antes_do_nome(self):
        self.assertEqual(self.buscar('529.982.247-25'), ['Antonia Ribeiro'])

    def test_removido_nao_aparece(self):
        removido = _pessoa('Joaquim Removido')
        Cidadao.objects.filter(pk=removido.pk).update(excluido_em=timezone.now())
        self.assertEqual(self.buscar('joaquim'), [])
