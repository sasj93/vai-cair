# Vai Cair!

Quem cai no Brasileirão? Tabela ao vivo, chance de rebaixamento recalculada a cada gol, simulador da reta final e, para cada clube, **“O que o [time] precisa para não cair?”** com todas as combinações de resultados.

Site estático: HTML, CSS e JavaScript puros, sem build e sem dependências.

**No ar:** https://sasj93.github.io/vai-cair/ · o jogo: https://sasj93.github.io/vai-cair/corrida.html

## Como abrir

Qualquer servidor estático serve. Por exemplo, na pasta do projeto:

```
python -m http.server 8737
```

e abra http://127.0.0.1:8737/. Também funciona abrindo o `index.html` direto (duplo clique).

## Como publicar

Está publicado no GitHub Pages (repositório `sasj93/vai-cair`): cada `git push` na branch `main` atualiza o site em cerca de 1 minuto. Também funciona em qualquer outra hospedagem de arquivos estáticos (Hostinger, Netlify, Vercel…). Não há servidor próprio: o navegador de cada visitante consulta a API pública da ESPN.

## Dados

- **Ao vivo:** `site.api.espn.com` (CORS aberto, sem chave). O site consulta a cada 20 s quando há jogo rolando ou começando, e a cada 5 min fora disso. Ele pausa quando a aba fica em segundo plano.
- **Retrato embutido:** `js/snapshot.js` traz todos os jogos da temporada. Se a API cair, o site usa esse retrato e avisa no topo.
- **Atualizar o retrato** (Node 18+):

  ```
  node tools/atualizar-dados.mjs        # temporada 2026
  node tools/atualizar-dados.mjs 2027   # outra temporada
  ```

  O script também baixa o escudo de clubes novos para `img/escudos/`.
- A tabela é recalculada a partir dos resultados e conferida com a classificação oficial. Punições de pontos são lidas da diferença entre as duas.

## A matemática

**Certeza matemática.** Para cada clube, o motor separa os rivais que ainda podem terminar acima ou abaixo dele. Depois enumera *todas* as combinações de vitória, empate e derrota dos jogos que os envolvem (até ~14 milhões; hoje são 4,8 milhões para Corinthians, Grêmio e Mirassol). Cada cenário vira **salvo**, **cai** ou **decide no saldo**, sempre pelo regulamento: pontos e depois vitórias. As frases do tipo “basta o Grêmio não vencer” saem de uma cobertura mínima exata desses cenários.

**Chance estimada.** Um modelo de Poisson com correção de Dixon–Coles dá a cada time força de ataque e de defesa, com mando de campo e mais peso para os jogos recentes. Ele é ajustado nos jogos da temporada e simula o restante do campeonato 100 mil vezes. Jogos em andamento partem do placar e do minuto atuais.

**Desempate (REC 2026, art. 15):** pontos, vitórias, saldo, gols pró e confronto direto (só com exatamente 2 clubes empatados). Cartões e sorteio não têm dados e viram sorteio nas simulações.

O detalhe está na página **Como calculamos** do próprio site.

## Queda Livre 2027 (o jogo)

`corrida.html`: o “Brasileirão 2027 decidido na bolinha”. Cada escudo vira uma bolinha, e as 20 despencam por cerca de 1,5 km de pista em 3D. A tabela da direita mostra a classificação em tempo real, e as 4 últimas caem para a Série B.

**Largada justa:** as 20 ficam lado a lado, na mesma linha, cada uma numa raia sorteada. O portão abre para todas ao mesmo tempo, e uma ladeira de ~24° dá velocidade.

**Pista, na ordem:**

1. Ladeira
2. Serpentina (com chicanes)
3. Floresta de pinos (com dentes nas paredes: ninguém passa pela borda sem bater)
4. **Funil Redemoinho**
5. Espiral (chicanes, lombadas, pinos e hélices)
6. Hélices
7. **Trampolim** e voo até a área de pouso
8. Ziguezague
9. Cortinas (portinholas com dobradiça)
10. Escadaria
11. **Centrífuga** (no meio exato do percurso: reagrupa o pelotão)
12. Martelos (pêndulos)
13. Pachinko
14. Moinhos
15. Bifurcação (duas raias com obstáculos diferentes)
16. Pistões
17. Curvas
18. Rebatedores
19. **Encruzilhada:** uma ilha alta divide a pista em dois caminhos — catracas giratórias à esquerda, bate-estacas à direita — que se reencontram e caem no Buraco Negro
20. **Buraco Negro** (segunda centrífuga, escura: reagrupa quem disparou)
21. **Salto final**
22. **Reta final:** dois pares de flíperes (lançam para a frente quem estiver ao lado) e duas muralhas (fileira de estacas com um vão que corre de um lado para o outro; a estaca não sobe com bolinha encostada, então quem o vão alcança sempre passa)

**Funis:** a calha chega tangente à borda, e a bolinha gira em espiral num perfil de poço gravitacional que termina num cone de 39°. O buraco do fundo é menor que duas bolinhas, então só passa uma por vez.

Se as bolinhas empilham em arco sobre o buraco, o funil se desentope sozinho:

- depois de 1,5 s sem ninguém passar, todas as bolinhas perto do buraco recebem um pulso de vibração juntas;
- se ainda assim nada passa, a bolinha mais baixa atravessa a pilha por 0,9 s, colidindo só com o funil.

**Centrífuga:** no lugar de um funil, um disco de 8 m de raio, inclinado 12° para o centro, com 6 pás. Ela serve para que ninguém dispare sozinho até a chegada.

- Girando rápido (1,05 rad/s), a força centrífuga prende as bolinhas na parede de fora: elas giram sem parar, mas não descem.
- A primeira a chegar gira sozinha por 22 s. Nesse tempo o pelotão alcança e entra.
- Então a Centrífuga freia e fica 5 s quase parada. O lote inteiro escorrega para o ralo do centro, e quem passa primeiro é decidido pela física, não pela ordem de chegada. Enquanto houver bolinha dentro, o ciclo se repete a cada ~15 s.
- Medido em 9 corridas: a distância de tempo entre o 1º e o 5º, que era de 7 a 25 s na entrada, cai para 1 a 7 s na saída. Quem entrou em 1º saiu em 1º em menos da metade das vezes.
- O Buraco Negro é a mesma máquina, no fim da prova: a primeira gira 18 s sozinha e as paradas duram 6 s.

**Emoção, medida:** `node tools/medir-emocao.mjs [corridas] [processos] [semente]` roda corridas completas em paralelo (64 em ~5 min). Mede quem ficou mais tempo na frente e se venceu, quem liderava aos 25/50/75%, trocas de liderança, distância entre 1º e 2º e onde as bolinhas travam. Nas mesmas 64 sementes, antes e depois do final novo (Encruzilhada, Buraco Negro centrífuga, flíperes e muralhas):

| | antes | depois |
|---|---|---|
| quem ficou mais tempo na frente venceu | 36% | 19% |
| ...e terminou no pódio | 67% | 36% |
| líder aos 75% do percurso venceu | 47% | 28% |
| trocas de liderança por corrida | 10,9 | 14,5 |
| bolinhas diferentes na liderança | 6,5 | 7,4 |
| tempo do vencedor na liderança | 29% | 17% |

**Física:** [Rapier](https://rapier.rs) (WebAssembly), em passo fixo de 1/120 s.

- As bolinhas têm colisão contínua, para não atravessar paredes.
- As cortinas usam juntas de revolução de verdade.
- Martelos, moinhos, hélices, pistões, bate-estacas e o rotor da Centrífuga são corpos cinemáticos.
- As curvas são inclinadas no máximo 18°: mais que isso prende bolinha lenta no canto de dentro.

**Câmeras:**

- **Diretor** (padrão): escolhe sozinho a melhor tomada, com legenda. As tomadas são:
  - largada, com a linha inteira no quadro;
  - funil cheio, em grua por cima da cuba;
  - de frente para o líder (a padrão): a câmera vai à frente, olhando para trás, e mostra quem vem atrás;
  - salto, com câmera fixa de frente para a rampa;
  - briga pela ponta e briga contra o Z4, também de frente;
  - reta final de frente, com a linha de chegada no quadro, e o vencedor cruzando a linha;
  - pelotão, líder (por trás) e lateral.
- Como a câmera funciona:
  - É um "drone" num trilho (o eixo da pista suavizado), atrás do foco e sempre acima das paredes.
  - Posição, distância, altura e ponto olhado passam por molas criticamente amortecidas: nada dá tranco.
  - A física confere a linha de visão (raio contra a geometria fixa) 10 vezes por segundo. Se algo tapa a bolinha, a câmera sobe; se há pista em cima, ela chega mais perto.
  - Um perfil calculado na largada faz a câmera subir antes de bordas de salto e curvas fechadas.
  - Onde há pista por cima (pouso de salto, saída de funil), a câmera passa por cima dela, nunca por dentro.
  - Na Espiral, que tem só uns 10 m entre uma volta e outra, vira perseguição curta.
  - Troca de foco longe, ou atrás da câmera, é corte com escurecimento curto, nunca voo pelo cenário. Trocar entre "de frente" e "por trás" é corte seco.
  - A câmera de frente soma a velocidade do líder ao alvo da mola: não fica para trás quando a bolinha acelera.
  - Para medir: `await VCCorrida.medirCamera({ semente: 11 })` no console roda a corrida inteira sem desenhar. Retorna quanto tempo o foco ficou tapado ou fora do quadro, o giro da câmera em °/s e os cortes.
- **Frente**, **Pelotão**, **Líder**, **Meu time** (clique num clube da tabela) e **Panorama**.
- Nada fica por cima da imagem: relógio e legenda ficam numa faixa acima do 3D; câmeras e velocidade, numa faixa abaixo; "Meu time" e "Nova corrida", em cima da classificação.
- Dentro da imagem, só ganham etiqueta as bolinhas da tomada atual, o líder e o seu time. O trecho em que o líder está aparece na faixa de cima, não em placas na pista.
- **Livre:**
  - botão do meio (clique do scroll) ou botão direito arrasta;
  - botão esquerdo gira;
  - a roda aproxima;
  - **W A S D** voa e **Q E** sobe e desce (Shift acelera);
  - duplo clique volta ao Diretor.

**Velocidade:** 1×, 2×, 4× ou 8×, além de pausa. A corrida completa leva cerca de 6 a 8 minutos em 1×.

**Requisitos:** precisa de servidor (módulos ES não carregam via `file://`). As bibliotecas ficam em `vendor/`, sem CDN.

**Testes sem gráficos:**

- `node tools/testar-corrida.mjs [semente]`: corrida inteira, com tempos, empurrões e resgates.
- `node tools/perfil-corrida.mjs [semente]`: tempo e travamentos por trecho.
- `node tools/medir-emocao.mjs [corridas] [processos] [semente]`: muitas corridas em paralelo; liderança, viradas e travamentos.

## Resubol (o outro jogo)

`resubol.html`. Você escolhe um time, e o Resubol decide no campinho os jogos que faltam para ele no Brasileirão (os jogos de verdade, com os adversários e o mando de campo reais). No fim, um botão leva esses placares para o simulador do site, que recalcula as chances de rebaixamento com eles. Também dá para jogar amistosos contra qualquer time (não contam para a tabela).

**O campinho, visto de cima:**

- Cercado de paredes. Embaixo, o gol do seu time (um buraco na parede); em cima, o gol do adversário. O buraco tem 3 m, para uma bola de 1 m.
- A bola entra com força por um canhão no meio de uma das laterais e vai batendo nas paredes até achar um gol. Ela nunca para: abaixo de uma velocidade mínima ganha embalo.
- As paredes vão ficando onduladas: três ondas por parede, que andam e são sorteadas a cada partida. Cada batida manda a bola para um lugar diferente. Perto dos gols e dos cantos a parede fica reta, então o buraco continua limpo.
- Os cantos são cortados (a bola nunca fica presa no canto) e as traves são redondas: dá bola na trave.
- O escudo de cada time fica pintado na grama da pequena área do seu gol (o seu embaixo, o do adversário em cima).
- Nas laterais, as arquibancadas com as duas torcidas nas cores dos times. Quando sai gol, a torcida de quem marcou pula.

**Sempre tem vencedor:** cada jogo tem 30 s de bola rolando (o relógio para na comemoração do gol). Se ainda está 0 a 0 depois dos 12 s, os gols vão abrindo devagar. Empatou aos 30 s: gol de ouro, com os gols mais largos, até alguém marcar.

**Calibrado em 2 000 partidas** (`node tools/testar-resubol.mjs`):

- 2,2 gols por jogo em média; placares mais comuns 1–0 (42%), 2–1 (26%), 2–0 (17%), 3–0, 3–2;
- 3% chegam 0 a 0 aos 30 s; 18% vão ao gol de ouro, que dura 5 s (mediana);
- o campo é simétrico: cada lado vence ~50%.

**Física:** própria, 2D, em `js/resubol/fisica.js` (roda no Node para os testes): bola contra segmentos de parede que se mexem (a velocidade da parede entra no quique), traves, passo de 1/480 s.

## Testar o ao vivo sem jogo rolando

No console do navegador:

```js
VCDebug.live("401841330", 0, 1, 63)  // Mirassol 0×1 Athletico-PR aos 63'
VCDebug.end("401841330")             // encerra o jogo
```

O site reage como num gol de verdade: alerta, recálculo e placas reordenadas. A próxima consulta à ESPN desfaz a simulação nos jogos do dia.

## Estrutura

```
index.html            casca da página
css/style.css         visual "Placar do Estádio"
js/engine.js          motor: modelo, Monte Carlo, enumeração exata, desempates (roda em Web Worker)
js/data.js            ESPN + retrato embutido
js/charts.js          gráficos SVG (escala fixa 0–100%)
js/app.js             telas, simulador, ao vivo
js/snapshot.js        retrato dos dados (gerado)
corrida.html          Queda Livre 2027 (jogo 3D)
resubol.html          Resubol (campinho de paredes onduladas)
js/resubol/           fisica.js (física 2D do campinho), jogo.js (three.js, partidas, painel)
js/corrida/           pista.js (geometria), fisica.js (Rapier), jogo.js (three.js, câmera, tabela)
vendor/               three.js r187 (MIT) e Rapier 0.21 (Apache-2.0), servidos localmente
fonts/                Big Shoulders Display, Barlow, Barlow Condensed (OFL, hospedadas aqui)
img/escudos/          escudos dos clubes (origem em img/escudos/FONTE.md)
tools/                atualizar-dados.mjs, testar-motor.mjs, testar-corrida.mjs, perfil-corrida.mjs, medir-emocao.mjs, testar-resubol.mjs
```

`node tools/testar-motor.mjs` roda o motor com os dados reais no terminal (chances, cenários e tempos).
