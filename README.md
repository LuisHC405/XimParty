# Salas de texto e voz

Aplicativo de navegador para conversar por texto, entrar em salas de voz e compartilhar câmera ou tela com outras pessoas.

> **Estado atual:** as mensagens de texto e os perfis ficam no navegador local. A lista de pessoas online e as chamadas usam o servidor Node.js. Veja [Dados e limites](#dados-e-limites) antes de compartilhar o endereço.

## Índice

- [Começar pelo modo local](#começar-pelo-modo-local)
- [Como o projeto funciona](#como-o-projeto-funciona)
- [Mapa dos arquivos](#mapa-dos-arquivos)
- [Rotas do servidor](#rotas-do-servidor)
- [Dados e limites](#dados-e-limites)
- [Entender o CRUD de mensagens](#entender-o-crud-de-mensagens)
- [Docker e acesso externo](#docker-e-acesso-externo)

## Começar pelo modo local

### Requisitos

- Node.js 20 ou mais recente para executar sem Docker.
- Um navegador moderno. O acesso ao microfone e à câmera precisa de `localhost` ou HTTPS.
- Docker Desktop se preferir executar com Docker.

### Executar com Node.js

1. Abra esta pasta no VS Code.
2. Abra o terminal integrado.
3. Execute:

   ```powershell
   node server.cjs
   ```

4. Acesse <http://localhost:8000/salas.html>.
5. Para encerrar, volte ao terminal e pressione `Ctrl+C`.

Mantenha o terminal aberto enquanto usa a aplicação. Ele executa o servidor necessário para carregar a página, atualizar a lista de pessoas online e sinalizar as chamadas.

### Executar com Docker

O Compose também inicia o Caddy, que exige credenciais. Prepare o arquivo `.env` conforme [Docker e acesso externo](#docker-e-acesso-externo) antes de iniciar.

Na pasta do projeto, execute:

```powershell
docker compose up --build -d
```

Abra <http://127.0.0.1:8081>. Para parar os serviços:

```powershell
docker compose down
```

## Como o projeto funciona

O aplicativo tem duas partes: o código do navegador, que desenha a interface e controla dispositivos, e o servidor Node.js, que entrega arquivos e mantém informações temporárias para presença e chamadas.

### Abrir a página

1. O navegador pede a página ao servidor iniciado por `server.cjs`.
2. `server/createAppServer.cjs` direciona a requisição para presença, voz, configuração ICE ou arquivos estáticos.
3. `server/staticFileService.cjs` entrega `salas.html`, `styles.css` e os módulos JavaScript.
4. `src/main.js` conecta os controles da página aos módulos de mensagens, voz e áudio.

### Entrar em uma chamada

1. `src/main.js` chama `openVoice` quando alguém escolhe uma sala de voz.
2. `src/voice/voiceSignaling.js` conversa com as rotas `/api/voice`.
3. `server/voiceRoomService.cjs` mantém a lista temporária de participantes e troca mensagens de sinalização.
4. `server/iceConfigService.cjs` fornece STUN e, quando configurado, credenciais TURN temporárias.
5. Os navegadores negociam uma conexão WebRTC. O áudio e o vídeo seguem entre os participantes quando a rede permite.

O servidor ajuda os navegadores a se encontrarem; ele não grava a chamada. A qualidade e a conexão dependem das permissões do navegador, da rede e, em algumas redes, de um servidor TURN.

## Mapa dos arquivos

| Arquivo ou pasta | Responsabilidade |
| --- | --- |
| `salas.html` | Estrutura da interface e controles da página. |
| `styles.css` | Cores, tipografia, layout e adaptação para telas menores. |
| `src/main.js` | Ponto de entrada: cria os módulos e conecta os controles da página. |
| `src/accounts/accounts.js` | Conta, perfil, lista de pessoas online e participantes da sala. |
| `src/preferences/preferences.js` | Preferências da pessoa, tema, fonte, volume e processamento do microfone. |
| `src/navigation/navigation.js` | Navegação pelas salas e recolhimento das laterais. |
| `src/media/videoTiles.js` | Cartões de câmera/tela, foco da transmissão e tela cheia. |
| `src/voice/voiceCall.js` | Entrada e saída das salas de voz, participantes e negociação WebRTC. |
| `src/media/mediaControls.js` | Controles de câmera, microfone, tela e configurações de transmissão. |
| `src/audio/soundboard.js` | Reprodução e envio de arquivos de áudio compatíveis com o navegador para a chamada. |
| `src/messages/messageCrud.js` | Criar, listar, editar e apagar mensagens. |
| `src/storage/localDatabase.js` | Adaptador de armazenamento local para mensagens e perfis. |
| `src/voice/voiceSignaling.js` | Cliente do protocolo de sinalização de voz. |
| `src/audio/audioLibrary.js` | Biblioteca de arquivos de áudio guardada no navegador. |
| `server.cjs` | Configuração de `HOST` e `PORT` e inicialização do servidor. |
| `server/createAppServer.cjs` | Roteamento HTTP entre os serviços. |
| `server/voiceRoomService.cjs` | Classe `VoiceRoomService`: participantes e eventos das chamadas. |
| `server/pagePresenceService.cjs` | Classe `PagePresenceService`: usuários online e suas sessões. |
| `server/staticFileService.cjs` | Classe `StaticFileService`: entrega segura dos arquivos da aplicação. |
| `server/iceConfigService.cjs` | Classe `IceConfigService`: fornece STUN e credenciais TURN temporárias para WebRTC. |
| `server/httpUtils.cjs` | Leitura de JSON, respostas HTTP e validação de fotos de perfil. |
| `Dockerfile` | Instruções para montar a imagem do aplicativo. |
| `compose.yaml` | Serviços Docker do aplicativo e do Caddy. |
| `Caddyfile` | Autenticação básica e encaminhamento ao aplicativo. |
| `CRUD.md` | Guia passo a passo do CRUD de mensagens. |

### Como as pastas do navegador se dividem

```text
src/
├── main.js                 # ponto de entrada e integração
├── accounts/               # conta, perfil e participantes
├── audio/                  # biblioteca e controles de áudio
├── media/                  # câmera, tela e cartões de transmissão
├── messages/               # CRUD de mensagens
├── navigation/             # navegação e painéis laterais
├── preferences/            # preferências pessoais
├── storage/                # persistência local no navegador
└── voice/                  # salas de voz, WebRTC e sinalização
```

`main.js` instancia os módulos e conecta as partes. As pastas agrupam arquivos pelo assunto: por exemplo, `voice/voiceCall.js` cuida da chamada e `media/mediaControls.js` controla câmera e tela. O servidor aceita arquivos estáticos dentro de `src/` e suas subpastas, então os imports do navegador usam esses novos caminhos.

### Por que o servidor está dividido em classes?

Cada classe tem uma responsabilidade principal. Se for alterar a lista de usuários online, comece em `PagePresenceService`; se for alterar salas de voz, comece em `VoiceRoomService`; se for mudar como os arquivos são encontrados e entregues, use `StaticFileService`. `createAppServer.cjs` liga esses serviços às rotas, e `server.cjs` apenas configura e inicia tudo.

`httpUtils.cjs` compartilha funções entre os serviços. O corpo JSON tem limite de 128 KB; as fotos enviadas na presença só são aceitas como JPEG em formato data URL e com tamanho limitado.

## Rotas do servidor

| Método e caminho | Serviço | Uso |
| --- | --- | --- |
| `GET /` ou `GET /salas.html` | Arquivos estáticos | Entrega a página principal. |
| `GET /src/...`, `GET /styles.css` | Arquivos estáticos | Entrega módulos e estilos do aplicativo. |
| `POST /api/presence/heartbeat` | Presença | Atualiza nome, cor, foto e sala da sessão ativa. |
| `GET /api/presence` | Presença | Lista as pessoas online. |
| `POST /api/presence/leave` | Presença | Remove a sessão quando a página fecha. |
| `GET /api/ice-config` | ICE | Entrega servidores STUN e credenciais TURN temporárias, se configurados. |
| `POST /api/voice/join` | Voz | Entra em uma sala de voz. |
| `GET /api/voice/poll` | Voz | Busca novos eventos da sala. |
| `POST /api/voice/presence` | Voz | Atualiza estado de microfone, câmera e tela. |
| `POST /api/voice/signal` | Voz | Encaminha mensagens usadas para negociar WebRTC. |
| `POST /api/voice/leave` | Voz | Sai da sala de voz. |

## Dados e limites

| Dado | Onde fica | O que isso significa |
| --- | --- | --- |
| Mensagens, perfis e anexos pequenos | `localStorage` do navegador | Não são sincronizados com o navegador dos amigos. Limpar os dados do site pode apagá-los. |
| Arquivos MP3 | IndexedDB do navegador | A biblioteca pertence ao navegador em que cada arquivo foi carregado. |
| Lista de pessoas online | Memória do servidor | É temporária e expira quando a página deixa de enviar atualizações. |
| Sessões e eventos de voz | Memória do servidor | São temporários; reiniciar o servidor encerra as sessões. |
| Fotos de perfil | Navegador do dono e presença temporária | Uma cópia JPEG pequena é enviada enquanto a pessoa está online para aparecer aos demais. |
| Áudio e vídeo | Conexões WebRTC | Não são gravados pelo aplicativo. |

O chat ainda não é um chat remoto compartilhado: para que todos recebam as mesmas mensagens, seria necessário criar uma API de chat com autenticação e um banco de dados.

## Entender o CRUD de mensagens

CRUD significa criar, ler, atualizar e apagar registros. No projeto, o caminho é:

1. `salas.html` mostra o campo de texto e o botão **Enviar**.
2. `src/main.js` abre a sala e conecta os controles.
3. `src/messages/messageCrud.js` valida e executa a operação sobre uma mensagem.
4. `src/storage/localDatabase.js` lê ou grava a mensagem no navegador.
5. A assinatura dos dados atualiza a lista mostrada na página.

Para acompanhar cada operação com mais detalhe e comparar a organização com o exemplo EventFlow, leia [CRUD.md](CRUD.md). O EventFlow serve como referência de aprendizado; não é usado pelo aplicativo.

## Docker e acesso externo

O Compose inicia o aplicativo e o Caddy. Atualmente, o Caddy recebe conexões em `127.0.0.1:8081`, exige Basic Auth e encaminha as requisições ao aplicativo na porta interna `8000`.

Para configurar as credenciais:

1. Copie `.env.example` para `.env`.
2. Defina `BASIC_AUTH_USER` e `BASIC_AUTH_HASH`. Para gerar o hash, execute:

   ```powershell
   docker run --rm -it caddy:2-alpine caddy hash-password
   ```

3. Coloque o hash exibido em `BASIC_AUTH_HASH` no `.env` e salve o arquivo.
4. Inicie com `docker compose up --build -d`.

O `Caddyfile` atual escuta em HTTP na porta interna `80`; sozinho, ele não configura HTTPS nem usa o valor `DOMAIN` do `.env`. Para compartilhar externamente, use um túnel HTTPS apontado para `http://127.0.0.1:8081` ou configure um proxy HTTPS apropriado. Não exponha a porta `8000` diretamente à internet. Nunca publique nem envie o arquivo `.env`.

### Melhorar rotas de voz com TURN

O aplicativo usa STUN por padrão. STUN ajuda os navegadores a encontrar uma rota direta; algumas redes ainda bloqueiam essa conexão. Para essas pessoas, configure um servidor TURN público (por exemplo, coturn em um VPS) com autenticação REST por segredo compartilhado. No `.env`, defina `TURN_URLS` com as URLs `turn:`/`turns:` separadas por vírgula e `TURN_SHARED_SECRET` com o mesmo segredo configurado no coturn. O servidor gera credenciais temporárias de seis horas para o navegador. O próprio projeto não hospeda nem fornece um relay TURN; o VPS/provedor TURN precisa estar ativo e com as portas de mídia liberadas.

