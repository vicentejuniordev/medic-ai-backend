# Operação — preparação da entrega 8

O destino escolhido depois desta preparação foi **Vercel + Neon**, com procedimento em [VERCEL_NEON.md](VERCEL_NEON.md). As unidades abaixo permanecem como alternativa para VPS e não são usadas na Vercel. No runtime Vercel, o rate limit agora é compartilhado no PostgreSQL e o expurgo usa cron autenticado diário.

Os arquivos em `deploy/systemd` são modelos para um host Linux com systemd e **uma instância da API**. Não foram instalados na máquina do usuário. Hospedagem, domínio, certificados, backup e limites do banco devem ser escolhidos e validados em homologação antes da publicação. Gemini continua bloqueado em produção enquanto B37 estiver aberta.

## Runtime e segredos

Prepare um usuário de serviço `medic-ai` e o aplicativo compilado em `/opt/medic-ai-backend`, legível pelo serviço e sem permissão de escrita para ele. Instale Node.js 24 no host e ajuste `/usr/bin/node` nas duas unidades para o caminho absoluto real do binário. O processo não carrega configuração interativa de shell ou NVM. Faça build e migrations como etapas de implantação, antes de iniciar a API; o serviço não instala dependências nem aplica migrations ao reiniciar.

Armazene a configuração fora do checkout, em `/etc/medic-ai/backend.env`, pertencente a root e com permissão 0600. O systemd lê esse arquivo antes de trocar para o usuário de serviço. Não coloque segredos no arquivo de unidade, no Git ou em comandos de shell. Use atribuições `CHAVE=valor`, sem `export` ou substituições de shell. O diretório de trabalho não deve conter `.env` de desenvolvimento.

Configuração necessária no arquivo privado:

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3333
DATABASE_URL=<URL-privada-do-PostgreSQL-18>
DATABASE_POOL_MAX=10
FRONTEND_ORIGIN=https://<dominio-do-frontend>
LOG_LEVEL=info
SESSION_TTL_DAYS=30
CHAT_TIMEOUT_MS=5000
CHAT_PROVIDER=deterministic
```

Substitua os valores entre `<...>`; o exemplo não está pronto para execução. A unidade da API força `NODE_ENV=production` e `HOST=127.0.0.1` no comando, inclusive se o arquivo estiver incorreto. O expurgo força produção e pool de uma conexão. Ambos exigem as demais configurações válidas, incluindo `FRONTEND_ORIGIN` HTTPS. Para banco remoto, configure TLS com validação do certificado conforme o serviço escolhido; não desabilite a validação para fazer a conexão funcionar.

## Pool de conexões

`DATABASE_POOL_MAX` aceita inteiros de 1 a 100, padrão 10. O valor se aplica à API e às CLIs que carregam a configuração; cada processo tem seu próprio pool. O timer usa pool 1 independentemente do arquivo compartilhado. O Prisma CLI possui conexões próprias durante migrations e não usa esse limite do adapter.

Some as conexões de API, scheduler, manutenção e migrations, reservando margem para administração. Por exemplo, API com pool 10 e expurgo com pool 1 podem ocupar até 11 conexões, além das ferramentas de implantação. Aumentar o pool exige medir capacidade e latência do PostgreSQL. A conexão e as consultas mantêm timeout de três segundos; relatórios e tarefas longas podem exigir outra estratégia, em vez de simplesmente aumentar concorrência.

## HTTPS e proxy

A API fica em loopback, acessível pelo proxy no mesmo host. O proxy HTTPS deve servir o frontend e encaminhar `/api` para `127.0.0.1:3333`, preservando caminho, `Origin` e cookies. Não reescreva a origem para esconder erro de configuração. Certificados, renovação, DNS e regras de firewall dependem da hospedagem escolhida e permanecem pendentes de validação.

O Fastify ainda não confia em headers de proxy para obter o IP: atrás do proxy, o rate limit em memória considera o IP do proxy e agrega o tráfego dos usuários. Esse limite conservador pode causar 429 mesmo com poucos usuários. Antes de tráfego público, defina e teste a cadeia de proxies confiáveis e a remoção de headers de IP fornecidos pelo cliente. Não habilite confiança irrestrita nesses headers. Antes de múltiplas réplicas, também implemente armazenamento compartilhado de rate limit; o limite diário Gemini já é compartilhado no PostgreSQL.

## Instalação das unidades após configurar o host

Revise os caminhos, usuário, grupo e arquivo de ambiente. Somente no host de destino já preparado:

```sh
sudo install -m 0644 deploy/systemd/medic-ai-api.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/medic-ai-sessions-purge.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/medic-ai-sessions-purge.timer /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/medic-ai-api.service /etc/systemd/system/medic-ai-sessions-purge.service /etc/systemd/system/medic-ai-sessions-purge.timer
sudo systemctl daemon-reload
sudo systemctl enable --now medic-ai-api.service
sudo systemctl enable --now medic-ai-sessions-purge.timer
```

As unidades restringem escrita no filesystem, acesso ao diretório pessoal e privilégios adicionais; usam diretório temporário privado e logs no journal. A API reinicia em falhas com limite de tentativas. O expurgo tem prazo de 15 minutos e não reinicia automaticamente em loop se houver erro. O timer dispara a cada hora, com atraso aleatório de até cinco minutos; `Persistent=true` recupera uma execução perdida após inatividade do timer. Uma unidade oneshot em execução não é iniciada novamente pelo mesmo timer.

Instale o timer em **um único host**. A unidade não fornece trava distribuída entre máquinas. Para desativar o agendamento, use `sudo systemctl disable --now medic-ai-sessions-purge.timer`; isso não interrompe uma execução de expurgo já iniciada.

## Verificação e falhas

```sh
curl --fail http://127.0.0.1:3333/api/v1/health/live
curl --fail http://127.0.0.1:3333/api/v1/health/ready
systemctl list-timers medic-ai-sessions-purge.timer
systemctl status medic-ai-api.service medic-ai-sessions-purge.service
journalctl -u medic-ai-sessions-purge.service --since today
```

O expurgo deve registrar `expired_sessions_purged` e a contagem de sessões removidas; banco indisponível retorna falha do processo. Monitore falhas e ausência de execuções do timer, readiness, taxas de 429/503 e saturação do pool. Antes da primeira execução, valide a retenção aprovada e backup: o comando exclui sessões expiradas e histórico em cascata. As sessões válidas são preservadas, e acessos expirados já são bloqueados pela API mesmo antes do expurgo.

## Pendências de aceite

B38 depende de escolher hospedagem/domínio, validar TLS de proxy/banco, armazenar e rotacionar segredos e medir o pool no ambiente real. B39 tem agendamento versionado para instância única, mas ainda depende de instalação e observação de execução no host. A política de IP/rate limit atrás do proxy deve ser resolvida antes de uso público; armazenamento compartilhado será necessário caso haja réplicas. B40 continua exigindo restauração de backup e ensaio de migration/rollback em homologação; B41 depende de observabilidade, privacidade e teste completo da implantação.
