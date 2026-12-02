"""
Em que estado está o banco: o que o `deploy/atualizar.sh` precisa saber antes do migrate.

Imprime uma palavra só:

- `django`: o SGCAS já preparou este banco antes. O migrate normal aplica só o que falta.
- `herdado`: é o banco do sistema anterior. As tabelas de dados existem (`users`, `citizens`...),
  mas o Django nunca as registrou. O migrate normal tentaria criá-las de novo, pararia no erro
  "already exists" e nunca chegaria à tabela da sessão de login (`django_session`, a última da
  fila): o sistema subiria com o login dando 500. A primeira vez precisa ser
  `migrate --fake-initial`, que registra as tabelas que já existem e cria só as que faltam.
- `vazio`: não há tabela do SGCAS. Numa atualização isso quer dizer banco errado (volume novo,
  POSTGRES_DB trocado), e não banco novo: os dados estão em outro lugar.

Só lê o banco.
"""
from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import connection
from django.db.migrations.recorder import MigrationRecorder

from apps.contas.models import Operador

# A migration que cria `users`. Registrada, o Django já cuidou deste banco.
PRIMEIRA_DO_SGCAS = ('contas', '0001_initial')


def estado_do_banco(conexao=connection) -> str:
    if Operador._meta.db_table not in conexao.introspection.table_names():
        return 'vazio'
    if PRIMEIRA_DO_SGCAS in MigrationRecorder(conexao).applied_migrations():
        return 'django'
    return 'herdado'


class Command(BaseCommand):
    help = 'Diz se o banco já foi preparado pelo SGCAS (django), é o do sistema anterior (herdado) ou está vazio.'

    def handle(self, *args, **opcoes):
        self.stdout.write(estado_do_banco())
