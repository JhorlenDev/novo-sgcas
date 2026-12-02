"""
O erro 500 precisa aparecer no log do container, com o traceback.

Com DEBUG=False o Django, por padrão, só manda o erro por e-mail aos ADMINS, e o
`docker compose logs` fica em silêncio: o login caiu em produção e a causa só foi
achada reproduzindo a requisição dentro do container. Aqui o teste escreve no
mesmo destino que o container usa (o handler `console`), sem atalho.
"""
import io
import logging
from unittest import mock

from django.test import Client, TestCase


class LogDoErro500(TestCase):
    def setUp(self):
        # O handler de verdade, o configurado em LOGGING; só o destino troca, para ler o que
        # ele escreveria no stderr do container.
        manipuladores = [
            h for h in logging.getLogger('django.request').handlers
            if isinstance(h, logging.StreamHandler)
        ]
        self.assertTrue(manipuladores, 'django.request precisa escrever no console')
        self.manipulador = manipuladores[0]
        self.saida = io.StringIO()
        destino_original = self.manipulador.setStream(self.saida)
        self.addCleanup(self.manipulador.setStream, destino_original)

    def test_erro_500_vai_para_o_log_com_o_traceback(self):
        with mock.patch(
            'apps.contas.views.keycloak.url_de_login',
            side_effect=RuntimeError('falha simulada no login'),
        ):
            resposta = Client(raise_request_exception=False).get('/api/auth/keycloak/login')

        self.assertEqual(resposta.status_code, 500)
        log = self.saida.getvalue()
        self.assertIn('Internal Server Error: /api/auth/keycloak/login', log)
        self.assertIn('Traceback', log)
        self.assertIn('RuntimeError: falha simulada no login', log)

    def test_resposta_4xx_nao_enche_o_log(self):
        # Sem sessão é 401/403: rotina, não erro do sistema.
        resposta = Client().get('/api/auth/me')

        self.assertIn(resposta.status_code, (401, 403))
        self.assertEqual(self.saida.getvalue(), '')
