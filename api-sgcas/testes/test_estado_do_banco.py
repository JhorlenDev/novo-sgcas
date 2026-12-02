"""
`estado_do_banco`: o que o `deploy/atualizar.sh` consulta antes do migrate.

O banco do sistema anterior tem as tabelas de dados, mas o Django nunca as registrou. Com o
migrate normal, ele parava em "already exists" antes de criar a tabela da sessão de login, e o
sistema subia com o login dando 500. O comando distingue esse banco do já preparado e do vazio.
"""
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.db import connection
from django.test import TestCase


def estado() -> str:
    saida = StringIO()
    call_command('estado_do_banco', stdout=saida)
    return saida.getvalue().strip()


class EstadoDoBanco(TestCase):
    def test_banco_ja_preparado_pelo_sgcas(self):
        self.assertEqual(estado(), 'django')

    def test_banco_do_sistema_anterior_sem_registro_das_migrations(self):
        # O banco herdado não tem a tabela de controle do Django. Dentro da transação do teste:
        # o Postgres desfaz o DROP no fim.
        with connection.cursor() as cursor:
            cursor.execute('DROP TABLE django_migrations')
        self.assertEqual(estado(), 'herdado')

    def test_banco_do_sistema_anterior_depois_de_um_migrate_que_parou_no_meio(self):
        # O migrate normal, antes de parar, registra o que conseguiu (contenttypes, auth...),
        # mas não a primeira migration do SGCAS.
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM django_migrations WHERE app NOT IN ('contenttypes', 'auth', 'admin')")
        self.assertEqual(estado(), 'herdado')

    def test_banco_sem_as_tabelas_do_sgcas(self):
        with mock.patch.object(connection.introspection, 'table_names', return_value=['django_migrations']):
            self.assertEqual(estado(), 'vazio')

    def test_imprime_uma_palavra_so(self):
        # O atualizar.sh lê a última linha da saída.
        saida = StringIO()
        call_command('estado_do_banco', stdout=saida)
        self.assertEqual(saida.getvalue(), 'django\n')
