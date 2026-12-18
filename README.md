<p align="center"><img src="icone/icone.png" width="128" alt="Ícone do Trama"></p>

![Licença MIT](https://img.shields.io/badge/licença-MIT-blue) ![Plataforma](https://img.shields.io/badge/plataforma-Windows-0078D6) ![Node](https://img.shields.io/badge/node-22%2B-339933)

# Trama

Canvas em que agentes do **Claude Code** conversam entre si e compartilham notas — como estações de trabalho ligadas por linhas, cada uma com seu próprio terminal.

## O que é

Cada nó do canvas é um `claude` de verdade, rodando num terminal só dele. As linhas que você desenha entre os nós definem quem pode falar com quem. Um clique cria um **orquestrador**: um agente que cria, liga, comanda e encerra os outros sozinho, sem você precisar copiar e colar nada entre terminais.

## Instalação

### Executável (recomendado)

Baixe o `.exe` mais recente na aba [Releases](../../releases) e dê dois cliques — é um portable, não precisa instalar nada.

Requer o [Claude Code](https://claude.com/claude-code) instalado (`claude` no terminal) e com login feito.

### Rodando do código-fonte

    npm install
    npx install-electron
    npm start

Se o PowerShell disser que a execução de scripts está desabilitada, use `npm.cmd start`.

Requer Node 22+.

### Gerando seu próprio executável

    npm run dist

Gera `release/Trama <versão>.exe`. Se o Trama estiver instalado em `%LOCALAPPDATA%\Programs\Trama`, o build já o atualiza: com o app fechado, na hora; com ele aberto, a versão nova espera em `proxima` e entra no lugar assim que você fechar o app. O script cuida sozinho de um bug do empacotador do Windows com caminhos de pasta acentuados — não precisa de nenhum passo manual.

## Como funciona

- Cada agente é um `claude` real em um terminal próprio. As linhas do canvas definem quem pode falar com quem.
- Os agentes usam o comando `trama` (`list`, `ask`, `send`, `wait`, `note`, `create`, `connect`, `remove`), que fala com um servidor local em 127.0.0.1. Cada terminal tem a própria chave.
- O pedido é colado no terminal do destinatário só quando ele está livre. A resposta vem do hook `Stop` do Claude Code, não da leitura da tela.
- Você cria um orquestrador com um clique; ele cria, liga, comanda e encerra agentes sozinho (até 12 por workspace). Um agente só encerra quem ele criou.
- O orquestrador só coordena: ele abre com a skill `trama:orquestrar` (em `recursos/plugin`), que ensina a planejar, delegar, acompanhar e conferir, e sem as ferramentas de editar arquivos. Todo trabalho vai para os agentes que ele cria.
- Os agentes rodam no modo automático do Claude Code: comandos de rotina não pedem aprovação.
- O uso da conta (sessão de 5 horas e semana), com o horário em que cada limite reseta, aparece numa barra no topo da janela e embaixo da caixa de digitação de cada agente. Os números vêm da linha de status do Claude Code (`trama status`).
- Esperas circulares (A espera B, que espera A) são recusadas.
- Quando um agente trava esperando sua aprovação, uma notificação nativa do Windows avisa mesmo com a janela em segundo plano — clicar nela leva direto a ele.
- O comando `trama` já vem liberado nos agentes do Trama; as outras permissões seguem as suas configurações.
- Cada workspace é uma pasta em `Documentos/Trama`, e os agentes trabalham dentro dela. O canvas e as notas ficam na subpasta `.trama` do workspace. As configurações do app ficam em `~/.trama`.

## O comando `trama`

```
Uso:
  trama list                       mostra quem você é e com quem está conectado
  trama ask "Nome" "mensagem"      pede algo a um agente e espera a resposta
  trama send "Nome" "mensagem"     pede sem esperar; devolve o número do pedido
  trama wait <número> [número...]  espera a resposta de um ou mais pedidos
  trama create agent "Nome" "papel e instruções"   cria um agente já ligado a você
  trama create note "Nome" "texto"                 cria uma nota já ligada a você
  trama connect "Nome" "Nome"      liga dois itens conectados a você
  trama remove "Nome"              encerra um agente ou nota que você criou
  trama note read "Nome"           lê uma nota
  trama note write "Nome" "texto"  substitui a nota
  trama note append "Nome" "texto" acrescenta ao fim da nota
```

Use `-` no lugar da mensagem ou do texto para ler da entrada padrão (heredoc).

## Código

- `src/main/mensageiro.ts`: fila, entrega e captura de respostas
- `src/main/terminais.ts`: processos dos terminais
- `src/main/workspaces.ts`: pastas, canvas e notas de cada workspace
- `src/main/main.ts`: janela, comandos, hooks e notificações
- `src/renderer/`: interface (`Canvas.tsx` cuida da arrumação, das ligações e da barra de ferramentas)
- `recursos/`: comando `trama` e instruções dadas aos agentes
- `empacotar.mjs`: gera o `.exe` com `electron-builder`

## Testes

    npm test
    node testes/ponta-a-ponta.mjs <pasta raiz> <saída> --falso

    node testes/equipe.mjs <pasta raiz> <saída>

`equipe.mjs` e o segundo sem `--falso` usam Claudes reais e consomem a sua conta.

## Licença

[MIT](LICENSE).
