# api-sgcas

Backend Django/DRF do SGCAS — Sistema de Gestão de Casos da Assistência Social de Tefé.

Este projeto expõe a API consumida pelo `front-sgcas`, integra login via Keycloak/Tefé Cidadão e organiza o fluxo de recepção, fila, atendimento e acompanhamentos.

## Stack

- Python 3.12
- Django 5.2 LTS
- Django REST Framework
- PostgreSQL
- Keycloak/Tefé Cidadão

## Como rodar localmente

### 1. Criar ambiente Python

```bash
cd api-sgcas
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

Edite o `.env` e confira principalmente:

```env
DATABASE_URL=postgresql://sgcas:change-me@localhost:5434/sgcas
DJANGO_SECRET_KEY=inseguro-apenas-para-desenvolvimento
FRONTEND_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3000

KEYCLOAK_URL=https://sso.tefe.am.gov.br
KEYCLOAK_REALM=prefeitura
KEYCLOAK_CLIENT_ID=sgcas-web
KEYCLOAK_CLIENT_SECRET=troque-pelo-secret-real
KEYCLOAK_REDIRECT_URI=http://localhost:3000/api/auth/keycloak/callback
```

### 3. Subir o banco

Há duas formas. As duas deixam o banco em `127.0.0.1:5434`, com o mesmo usuário, senha e nome de banco, então o `.env` não muda de uma para a outra.

#### Com Docker

```bash
docker compose -f docker-compose.yml -f compose.dev.yml up -d --wait postgres
```

Com o override `compose.dev.yml`, o PostgreSQL fica acessível apenas em `127.0.0.1`. Configure a mesma senha em `POSTGRES_PASSWORD` e `DATABASE_URL` no `.env`. O Compose base não publica a porta do banco. Exemplo local:

```txt
localhost:5434
database: sgcas
user: sgcas
password: valor de POSTGRES_PASSWORD
```

#### Sem Docker

Para computador com pouca memória ou pouco disco. O Docker no Windows roda uma máquina virtual inteira só para o banco. Instalado direto na máquina, o PostgreSQL usa uns 20–30 MB de RAM e cerca de 200 MB de disco. Use a versão **16**, a mesma da produção. A produção continua com Docker: isto vale só para desenvolver.

**Windows**, com o pacote zip (sem instalador e sem precisar de administrador):

1. Baixe o *zip archive* do PostgreSQL 16 para Windows x64 em <https://www.enterprisedb.com/download-postgresql-binaries>.
2. Extraia a pasta `pgsql` em `%USERPROFILE%\dev\pgsql` (ou outro lugar, ajustando os comandos). Só `bin`, `lib` e `share` são necessárias: pode apagar `pgAdmin 4`, `StackBuilder`, `doc`, `include` e `symbols`. Com só as três, o programa ocupa cerca de 125 MB.
3. No PowerShell, crie o banco uma única vez. O `initdb` pede uma senha: use a de `DATABASE_URL`.

   ```powershell
   $PG = "$env:USERPROFILE\dev\pgsql\bin"; $DATA = "$env:USERPROFILE\dev\pgdata"

   & "$PG\initdb.exe" -D $DATA -U sgcas -W -A scram-sha-256 -E UTF8 --locale=C
   Add-Content "$DATA\postgresql.conf" "`nport = 5434`nlisten_addresses = 'localhost'"
   & "$PG\pg_ctl.exe" start -D $DATA -l "$DATA\inicializacao.log" -w
   & "$PG\createdb.exe" -h 127.0.0.1 -p 5434 -U sgcas sgcas
   ```

   Como no container, `sgcas` é o dono do servidor. Isso também deixa o `manage.py test` criar o banco de testes.

O banco **não liga sozinho** com o Windows. Ligue antes de subir a API e desligue ao terminar, para devolver a memória:

```powershell
& "$env:USERPROFILE\dev\pgsql\bin\pg_ctl.exe" start -D "$env:USERPROFILE\dev\pgdata" -l "$env:USERPROFILE\dev\pgdata\inicializacao.log" -w
& "$env:USERPROFILE\dev\pgsql\bin\pg_ctl.exe" stop -D "$env:USERPROFILE\dev\pgdata"
```

Se quiser, guarde essas duas linhas em `pg-ligar.cmd` e `pg-desligar.cmd` numa pasta do `PATH`.

**Linux e macOS:** instale o PostgreSQL 16 pelo gerenciador de pacotes (`postgresql-16` no apt, `postgresql@16` no Homebrew), crie o usuário `sgcas` como superusuário, com a senha de `DATABASE_URL`, e o banco `sgcas`. Depois ponha a porta do pacote em `DATABASE_URL` ou mude `port` para `5434` no `postgresql.conf`.

### 4. Rodar migrations

```bash
set -a; . ./.env; set +a
.venv/bin/python manage.py migrate
```

### 5. Cadastrar dados institucionais básicos

```bash
set -a; . ./.env; set +a
.venv/bin/python manage.py cadastrar_servicos
```

### 6. Subir API

```bash
set -a; . ./.env; set +a
.venv/bin/python manage.py runserver 0.0.0.0:8000
```

API local:

```txt
http://localhost:8000/api
```

## Rodar com Docker

```bash
cp .env.example .env
# edite o .env: POSTGRES_PASSWORD (sem valor padrão; o Compose recusa subir sem ela) e as chaves
docker compose up -d --build
```

Se rodar a API dentro do Docker, o serviço `api` usa o PostgreSQL interno do compose.

## Pôr em produção

O container sobe direto no gunicorn e **não roda migrations sozinho**. A ordem é:

```bash
docker compose build api
docker compose run --rm api python manage.py migrate
docker compose run --rm api python manage.py cadastrar_servicos   # só na primeira vez
docker compose up -d
```

Pular o `migrate` deixa a API no ar contra um esquema desatualizado, e os
endpoints que usam as colunas novas falham em tempo de requisição.

### O container é fechado de propósito

A API roda **sem root** (uid `10001`), com o sistema de arquivos **somente leitura**, sem
capacidades extras e sem poder ganhar privilégio (`read_only`, `cap_drop: ALL` e
`no-new-privileges` no `docker-compose.yml`). Só dois lugares aceitam escrita: `/tmp` e o
volume dos anexos. Quem conseguir executar algo dentro do container não consegue alterar o
código. Os anexos (RG, comprovantes) ficam no volume do Docker `armazenamento`, que já nasce
com o dono certo.

Backup e restauração dos anexos (o volume se chama `api-sgcas_armazenamento` quando o
Compose roda dentro da pasta `api-sgcas`):

```bash
# backup
docker run --rm -v api-sgcas_armazenamento:/dados:ro -v "$PWD":/backup alpine \
  tar czf /backup/anexos-$(date +%F).tar.gz -C /dados .
# restauração (o chown devolve o dono ao usuário da API)
docker run --rm -v api-sgcas_armazenamento:/dados -v "$PWD":/backup alpine \
  sh -c "cd /dados && tar xzf /backup/anexos-AAAA-MM-DD.tar.gz && chown -R 10001:10001 /dados"
```

Quem usava a antiga pasta `./armazenamento` do servidor copia o conteúdo para o volume com o
mesmo comando de restauração (empacotando a pasta com `tar czf`).

### Variáveis que precisam de valor real

`.env.example` traz só marcadores. Antes de expor a API:

| Variável | Observação |
| --- | --- |
| `DEBUG` | `False` |
| `ALLOWED_HOSTS` | host de `SGCAS_API_URL` (ex.: `localhost`); o Next troca o `Host`, então o domínio público não chega à API |
| `DJANGO_SECRET_KEY` | a API se recusa a subir com a chave padrão e `DEBUG=False` |
| `POSTGRES_PASSWORD` | senha do banco |
| `CORS_ORIGIN` / `FRONTEND_URL` | domínio do front |
| `KEYCLOAK_CLIENT_SECRET` | segredo do cliente no SSO |

### Cifragem dos dados pessoais

Obrigatória em produção: com `DEBUG=False` a API não sobe com a cifragem desligada nem
com as chaves ausentes, inválidas ou iguais. Em desenvolvimento é opcional. Gere **duas**
chaves distintas:

```bash
python -c "import base64, os; print(base64.b64encode(os.urandom(32)).decode())"
```

Preencha `PII_ENCRYPTION_KEY` e `PII_HMAC_KEY` (e `PII_ENCRYPTION_ENABLED=true`, que em
produção já é o padrão) e, se o banco já tem cadastros, rode o backfill:

```bash
docker compose run --rm api python manage.py cifrar_dados_pessoais --simular
docker compose run --rm api python manage.py cifrar_dados_pessoais
```

O backfill não é opcional numa base que já tem cadastros: com a cifragem ligada
a busca por documento passa a usar índice cego, e quem foi gravado antes não tem
índice — sumiria da consulta por CPF, NIS e e-mail sem erro nenhum na tela.

O índice de CPF e NIS é calculado sobre os dígitos, então a busca acha o cadastro com ou sem
pontos e traço, e o mesmo CPF nas duas grafias é um cadastro só. O comando também refaz os
índices gravados antes dessa regra: rode-o de novo ao atualizar o código numa base que já
tinha cifragem (`--simular` mostra quantos serão refeitos).

**Guarde as chaves fora do servidor.** Sem elas não há como decifrar o que já
foi gravado.

### Integração com o Tefé Cidadão

O pré-cadastro cria a conta da pessoa no SSO durante o atendimento. Vem
desligado; para ativar, preencha `PRECADASTRO_CLIENT_ID` e
`PRECADASTRO_CLIENT_SECRET` (conta de serviço no realm) e ponha
`PRECADASTRO_ENABLED=true`.

Falha no SSO nunca derruba o cadastro: a pessoa já foi atendida, o registro
dela existe, e o resultado volta na resposta para o atendente saber o que dizer.

## Login e permissões

O SGCAS não usa senha própria. O login começa aqui:

```txt
GET /api/auth/keycloak/login
```

O Keycloak deve ter o client:

```txt
sgcas-web
```

Com callback:

```txt
http://localhost:3000/api/auth/keycloak/callback
```

Roles esperadas no Keycloak, de preferência como client roles do `sgcas-web`:

```txt
ADMIN
COORDENADOR
ASSISTENTE_SOCIAL
TECNICO
RECEPCIONISTA
GESTOR_ACOES_ITINERANTES
VISUALIZADOR
```

Se o usuário entrar pelo Tefé Cidadão sem role SGCAS, a API registra um pedido de acesso e o front mostra a tela de aguardando liberação. O administrador aprova o pedido, escolhe o perfil e vincula uma unidade.

## Fluxo principal do sistema

### 1. Recepção

A recepção busca ou cadastra o cidadão.

Depois de selecionar o cidadão, o sistema mostra histórico e casos recentes para evitar duplicidade.

A recepção pode:

- finalizar no balcão, registrando o motivo;
- criar um novo caso;
- gerar senha para fila;
- definir prioridade da senha.

Senhas seguem o padrão:

```txt
UR001 = urgente
PR001 = prioridade alta
NR001 = normal
BX001 = baixa
```

### 2. Fila / Atendimento

O atendente chama o próximo da fila.

Ao chamar:

- a senha muda para `EM_ATENDIMENTO`;
- o caso muda para `EM_ATENDIMENTO`;
- o técnico/atendente fica vinculado;
- a API devolve cidadão, caso e histórico.

Durante o atendimento, o atendente pode:

- registrar observação/evolução;
- encaminhar para outra unidade ou órgão externo;
- concluir o atendimento;
- marcar como não compareceu.

### 3. Não compareceu

Quando a pessoa é chamada e não aparece:

- a senha vira `DESISTIU`;
- o caso vira `CANCELADO`;
- uma observação é gravada no caso.

Endpoint:

```txt
POST /api/queues/:senha_id/nao-compareceu
```

### 4. Acompanhamentos

A aba de acompanhamentos mostra os casos por situação:

- `EM_TRIAGEM`
- `EM_ATENDIMENTO`
- `CONCLUIDO`
- `ENCAMINHADO`
- `CANCELADO`

O modal do caso mostra dados conforme a etapa atual.

## Endpoints principais

```txt
GET  /api/auth/me
GET  /api/auth/keycloak/login
POST /api/auth/logout
POST /api/auth/access-request/resend

GET  /api/access-requests/
POST /api/access-requests/:id/aprovar

GET    /api/users/
PUT    /api/users/:id
PUT    /api/users/:id/perfil
DELETE /api/users/:id

GET  /api/citizens/
POST /api/citizens/novo
GET  /api/citizens/:id
GET  /api/citizens/:id/historico

GET  /api/reception/painel
GET  /api/reception/atendimentos
POST /api/reception/atendimento

GET  /api/queues/
GET  /api/queues/painel
GET  /api/queues/painel/:grupo
GET  /api/queues/atendimento-atual
GET  /api/queues/em-atendimento
GET  /api/queues/:senha_id/retomar
POST /api/queues/chamar-proximo
POST /api/queues/:senha_id/nao-compareceu

GET  /api/cases/
GET  /api/cases/resumo
POST /api/cases/:id/observacao
POST /api/cases/:id/encaminhar
POST /api/cases/:id/concluir

GET  /api/institutional/units
GET  /api/institutional/services
GET  /api/institutional/demands
GET  /api/institutional/coordinations
```

## Testes

```bash
set -a; . ./.env; set +a
.venv/bin/python manage.py test testes --noinput
```

Check rápido:

```bash
set -a; . ./.env; set +a
.venv/bin/python manage.py check
```

## Observações

- Não commite `.env`.
- Use `.env.example` como base.
- Os dados sensíveis de cidadão são cifrados (`PII_ENCRYPTION_ENABLED`, obrigatório em
  produção) — numa base já povoada, rode `manage.py cifrar_dados_pessoais` logo em seguida.
- Antes de produção, revise migrations e variáveis do Keycloak.
