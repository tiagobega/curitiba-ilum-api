FROM node:24-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* ./
RUN pnpm install --frozen-lockfile
COPY . .
# O prune nao roda os scripts: o `postinstall` chamaria uma CLI de desenvolvimento ja removida.
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN groupadd --system app && useradd --system --gid app app
# A imagem base atrasa patches Debian ja publicados, e o scan da imagem final reprova achado alto com
# correcao. Remendar pacote por pacote so cobria o que alguem ja tinha visto falhar: o upgrade traz
# toda revisao corrigida que o Debian publicou. O custo e o build mudar conforme o repositorio do dia.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*
# O runtime executa apenas `node`. Remover o npm empacotado na imagem base elimina as
# vulnerabilidades das dependencias dele e tira do container a capacidade de instalar pacotes.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build --chown=app:app /app/package.json ./package.json
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT??'3000')+'/health/live').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "--import", "./dist/telemetry.js", "dist/composition/run-api.js"]
