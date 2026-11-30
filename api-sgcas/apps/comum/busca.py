"""
Busca por nome que ignora acento, maiúscula e a ordem das palavras.

No balcão se digita "joao silva" para achar "João da Silva". Comparar a coluna
direto com `icontains` falhava nas três coisas: o acento ("Joao" não achava
"João"), a palavra do meio ("joao silva" não achava "João da Silva") e, em banco
criado com o idioma C, a maiúscula acentuada (o `upper()` do PostgreSQL só
converte letras sem acento nesse modo).

Os acentos saem dentro do próprio banco, com `translate`: não depende da extensão
`unaccent` nem do idioma em que o banco foi criado. Depois de tirar o acento sobra
só letra sem acento, que `lower()` converte em qualquer idioma. O termo digitado
passa pela mesma limpeza aqui, em Python, e cada palavra dele precisa aparecer no
nome, em qualquer ordem.
"""
import unicodedata

from django.db.models import F, Func, Q, QuerySet, TextField, Value
from django.db.models.functions import Lower

# As letras acentuadas dos nomes brasileiros e a letra sem acento de cada uma, na
# mesma posição. `translate` troca caractere por caractere, então as duas precisam
# ter o mesmo tamanho (conferido em `testes/test_busca_por_nome.py`).
COM_ACENTO = 'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ'
SEM_ACENTO = 'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy'

_APELIDO = 'nome_para_busca'


def normalizar(texto: str | None) -> str:
    """O texto sem acento e em minúsculas, como o banco compara."""
    decomposto = unicodedata.normalize('NFKD', texto or '')
    return ''.join(c for c in decomposto if not unicodedata.combining(c)).lower()


def palavras(termo: str | None) -> list[str]:
    return normalizar(termo).split()


def _nome_sem_acento(campo: str):
    return Lower(Func(
        F(campo), Value(COM_ACENTO), Value(SEM_ACENTO),
        function='translate', output_field=TextField(),
    ))


def filtrar_por_nome(consulta: QuerySet, campo: str, termo: str, ou: Q | None = None) -> QuerySet:
    """
    Registros cujo `campo` contém todas as palavras do `termo`, em qualquer ordem.

    `ou` é uma condição alternativa (por exemplo, o protocolo do caso): o registro
    entra se casar com o nome *ou* com ela. Termo sem palavra nenhuma não casa
    nome algum — só a alternativa, se houver.
    """
    por_nome = Q()
    for palavra in palavras(termo):
        por_nome &= Q(**{f'{_APELIDO}__contains': palavra})

    if not por_nome:
        return consulta.filter(ou) if ou is not None else consulta.none()

    condicao = por_nome | ou if ou is not None else por_nome
    return consulta.alias(**{_APELIDO: _nome_sem_acento(campo)}).filter(condicao)
