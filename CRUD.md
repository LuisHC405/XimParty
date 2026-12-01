# CRUD de mensagens

Este guia acompanha o caminho de uma mensagem desde o botão na página até o armazenamento local. O projeto EventFlow foi usado somente como exemplo de organização.

## O que significa CRUD?

| Letra | Operação | Exemplo em Salas |
| --- | --- | --- |
| C | Create (criar) | Enviar uma mensagem. |
| R | Read (ler) | Abrir uma sala e listar mensagens. |
| U | Update (atualizar) | Editar uma mensagem sua. |
| D | Delete (apagar) | Apagar uma mensagem. |

O servidor Node.js deste projeto cuida dos arquivos, da presença e da sinalização das chamadas. As mensagens ainda são armazenadas no `localStorage` do navegador e não aparecem automaticamente nos computadores dos amigos.

## Onde cada parte fica

| Parte do fluxo | Arquivo | Responsabilidade |
| --- | --- | --- |
| Botão e campo de mensagem | `salas.html` | Mostra o campo `#txt` e o botão `#bsend`. |
| Coordenação da página | `src/main.js` | Abre a sala e liga os controles ao CRUD. |
| Regras das mensagens | `src/messages/messageCrud.js` | Cria, lista, edita e apaga mensagens; verifica autoria. |
| Armazenamento | `src/storage/localDatabase.js` | Lê e grava os dados locais no navegador. |

No EventFlow, uma operação costuma passar por rota, controller, service, repository e entity. Neste CRUD, `messageCrud.js` concentra as operações e `localDatabase.js` guarda os dados. A API Node deste projeto ainda não tem rotas de mensagens.

## Create: criar uma mensagem

1. A pessoa escreve no campo `#txt` e envia.
2. `src/messages/messageCrud.js` valida o texto e verifica se há perfil.
3. A função chama `add()` na coleção da sala.
4. `src/storage/localDatabase.js` cria um identificador e grava o objeto no `localStorage`.
5. A assinatura dos dados redesenha a lista na página.

O objeto guarda informações como texto, nome do autor, identificador do autor e horário.

## Read: ler mensagens

1. `openText(id)` em `src/main.js` seleciona uma sala.
2. `messageCrud.open(id)` em `src/messages/messageCrud.js` assina a coleção `chat-<sala>`.
3. Cada registro é transformado em um elemento dentro de `#msgs`.
4. Ao trocar de sala, a assinatura antiga é encerrada para não misturar as mensagens.

A consulta ordena as mensagens pelo horário e limita quantas ficam carregadas. O nome `onSnapshot` imita uma interface de banco em tempo real, mas a implementação atual lê o armazenamento do próprio navegador.

## Update: editar uma mensagem

1. Uma mensagem sua mostra o controle **Editar**.
2. `editButton(...)` pede o novo texto e valida o resultado.
3. `update()` altera o registro encontrado pelo identificador.
4. A lista atualizada aparece na página.

O identificador do autor é comparado ao perfil atual para decidir se o controle de edição aparece.

## Delete: apagar uma mensagem

1. Uma mensagem sua ou de um administrador mostra **Apagar**.
2. `deleteButton(...)` pede confirmação.
3. `delete()` remove o registro pelo identificador.
4. A assinatura atualiza a lista.

## Como seguir no VS Code

1. Abra `salas.html` e procure `id="bsend"`.
2. Em `src/messages/messageCrud.js`, procure onde esse botão chama a função de criação.
3. Siga essa chamada até `src/storage/localDatabase.js` para ver como `add()` grava os dados.
4. Repita o caminho com `editButton` e `deleteButton`.

Para entender as demais partes da aplicação, comece pelo [README](README.md), que inclui o mapa da arquitetura e as rotas do servidor.

