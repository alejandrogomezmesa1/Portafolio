#!/usr/bin/env node
// Sincroniza data/projects.json con los repositorios de GitHub.
//
// - Agrega los repos nuevos (con valores por defecto para editar a mano).
// - Actualiza SOLO el bloque "github" de cada proyecto (lenguajes, fechas, demo, estrellas...).
// - Nunca toca los campos editados a mano: title, description, category, tags, featured, hidden, order.
// - Marca con "missing": true los proyectos que ya no existen en GitHub (no los borra).
//
// Uso:
//   node scripts/sync.mjs                 # usa el token de `gh auth token` o GITHUB_TOKEN
//   GITHUB_OWNER=otro node scripts/sync.mjs

import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataFile = path.join(root, "data", "projects.json");

function getToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
  } catch {
    console.error("No hay token: define GITHUB_TOKEN o inicia sesión con `gh auth login`.");
    process.exit(1);
  }
}

const token = getToken();

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors, null, 2));
  return json.data;
}

const QUERY = `
query($owner: String!, $cursor: String) {
  repositoryOwner(login: $owner) {
    login
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, orderBy: {field: PUSHED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name url description homepageUrl isPrivate isFork isArchived
        stargazerCount forkCount createdAt updatedAt pushedAt
        primaryLanguage { name color }
        languages(first: 12, orderBy: {field: SIZE, direction: DESC}) {
          totalSize
          edges { size node { name color } }
        }
        repositoryTopics(first: 20) { nodes { topic { name } } }
        defaultBranchRef { target { ... on Commit { history { totalCount } } } }
      }
    }
  }
}`;

async function fetchRepos(owner) {
  const repos = [];
  let cursor = null;
  do {
    const data = await gql(QUERY, { owner, cursor });
    const page = data.repositoryOwner.repositories;
    repos.push(...page.nodes);
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  return repos;
}

function toGithubBlock(r) {
  const total = r.languages.totalSize || 0;
  return {
    url: r.url,
    private: r.isPrivate,
    fork: r.isFork,
    archived: r.isArchived,
    description: r.description || "",
    homepage: r.homepageUrl || "",
    stars: r.stargazerCount,
    forks: r.forkCount,
    commits: r.defaultBranchRef?.target?.history?.totalCount ?? 0,
    topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
    primaryLanguage: r.primaryLanguage?.name ?? null,
    languages: r.languages.edges.map((e) => ({
      name: e.node.name,
      color: e.node.color || "#888888",
      percent: total ? Math.round((e.size / total) * 1000) / 10 : 0,
    })),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    pushedAt: r.pushedAt,
  };
}

function prettify(name) {
  return name
    .replace(/[-_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  let data;
  try {
    data = JSON.parse(await readFile(dataFile, "utf8"));
  } catch {
    data = { owner: null, categories: [], projects: [] };
  }

  const owner =
    process.env.GITHUB_OWNER ||
    data.owner ||
    execFileSync("gh", ["api", "user", "-q", ".login"], { encoding: "utf8" }).trim();

  console.log(`Leyendo repositorios de ${owner}...`);
  const repos = await fetchRepos(owner);
  const byName = new Map(data.projects.map((p) => [p.name, p]));
  const seen = new Set();
  let added = 0;

  for (const r of repos) {
    seen.add(r.name);
    const existing = byName.get(r.name);
    if (existing) {
      existing.github = toGithubBlock(r);
      delete existing.missing;
    } else {
      data.projects.push({
        name: r.name,
        title: prettify(r.name),
        description: r.description || "",
        category: "otros",
        tags: [],
        featured: false,
        hidden: false,
        github: toGithubBlock(r),
      });
      added++;
    }
  }

  let missing = 0;
  for (const p of data.projects) {
    if (!seen.has(p.name)) {
      p.missing = true;
      missing++;
    }
  }

  data.owner = owner;
  data.syncedAt = new Date().toISOString();
  await writeFile(dataFile, JSON.stringify(data, null, 2) + "\n");
  console.log(
    `Listo: ${repos.length} repos (${added} nuevos, ${missing} ya no están en GitHub) → data/projects.json`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
