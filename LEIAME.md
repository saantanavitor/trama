# Trama

Canvas em que agentes do Claude Code conversam entre si e compartilham notas.

    npm install
    npx install-electron
    npm start

Se o PowerShell disser que a execução de scripts está desabilitada, use `npm.cmd start`.

Requer Node 22+ e o Claude Code instalado (`claude` no terminal) e com login feito.

## Como funciona

- Cada agente é um `claude` real em um terminal próprio. As linhas do canvas definem quem pode falar com quem.
- Os agentes usam o comando `trama` (`list`, `ask`, `send`, `wait`, `note`, `create`, `connect`, `remove`), que fala com um servidor local em 127.0.0.1. Cada terminal tem a própria chave.
- O pedido é colado no terminal do destinatário só quando ele está livre. A resposta vem do hook `Stop` do Claude Code, não da leitura da tela.
- Você cria um orquestrador com um clique; ele cria, liga, comanda e encerra agentes sozinho (até 12 por workspace). Um agente só encerra quem ele criou.
- Esperas circulares (A espera B, que espera A) são recusadas.
- O comando `trama` já vem liberado nos agentes do Trama; as outras permissões seguem as suas configurações.
- Cada workspace é uma pasta em `Documentos/Trama`, e os agentes trabalham dentro dela. O canvas e as notas ficam na subpasta `.trama` do workspace. As configurações do app ficam em `~/.trama`.

## Código

- `src/main/mensageiro.ts`: fila, entrega e captura de respostas
- `src/main/terminais.ts`: processos dos terminais
- `src/main/workspaces.ts`: pastas, canvas e notas de cada workspace
- `src/main/main.ts`: janela, comandos e hooks
- `src/renderer/`: interface (`Canvas.tsx` cuida da arrumação e das ligações)
- `recursos/`: comando `trama` e instruções dadas aos agentes

## Testes

    npm test
    node testes/ponta-a-ponta.mjs <pasta raiz> <saída> --falso

    node testes/equipe.mjs <pasta raiz> <saída>

`equipe.mjs` e o segundo sem `--falso` usam Claudes reais e consomem a sua conta.
