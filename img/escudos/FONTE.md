# Escudos dos clubes

Origem: CDN de logos da ESPN, baixados em 26/11/2026 em 160 × 160 px (PNG com transparência):

    https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/<id>.png&h=160&w=160

O nome de cada arquivo é o id do clube na ESPN (o mesmo usado em `js/snapshot.js`).
Os escudos são marcas dos respectivos clubes e aparecem só para identificá-los; não foram redesenhados.
Clubes novos são baixados automaticamente por `node tools/atualizar-dados.mjs`.

## Versões para fundo escuro (`escuro/`)

Usadas sobre fundos escuros (coluna “Outros jogos”, etiquetas de rebaixado). São as variantes “dark” da ESPN, com contorno claro:

    https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500-dark/<id>.png&h=160&w=160

Exceção: `escuro/3458.png` (Athletico-PR). A variante dark da ESPN mostra o escudo antigo de 1924, então o arquivo foi gerado a partir do escudo atual (`3458.png`) com um contorno branco de ~3 px, no mesmo estilo das demais.
