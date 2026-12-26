// Reads public GitHub data into profile/data/github.json. Needs GITHUB_TOKEN.
import fs from 'node:fs';

const here = new URL('./', import.meta.url);
const config = JSON.parse(fs.readFileSync(new URL('config.json', here), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set: nothing fetched. The cards use sample data unless profile/data/github.json exists.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { data, errors } = await res.json();
  if (errors) throw new Error(errors.map((e) => e.message).join('; '));
  if (!data.user) throw new Error(`No GitHub user "${variables.login}"`);
  return data.user;
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const login = config.username;

const user = await gql(
  `query($login: String!) {
    user(login: $login) {
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login },
);

// Commits are counted per year by the API, so add the years up.
const years = user.contributionsCollection.contributionYears;
const perYear = years.length
  ? await gql(
      `query($login: String!) { user(login: $login) { ${years
        .map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { totalCommitContributions }`)
        .join(' ')} } }`,
      { login },
    )
  : {};

const repos = [];
let repoCount = 0;
for (let after = null, more = true; more; ) {
  const { repositories } = await gql(
    `query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, orderBy: {field: NAME, direction: ASC}) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { name stargazerCount languages(first: 50) { edges { size node { name } } } }
        }
      }
    }`,
    { login, after },
  );
  repoCount = repositories.totalCount;
  repos.push(...repositories.nodes);
  more = repositories.pageInfo.hasNextPage;
  after = repositories.pageInfo.endCursor;
}

const languages = {};
for (const repo of repos) {
  if (config.ignoreRepos?.includes(repo.name)) continue;
  for (const { size, node } of repo.languages.edges) languages[node.name] = (languages[node.name] ?? 0) + size;
}

const calendar = user.contributionsCollection.contributionCalendar;
const out = {
  commits: Object.values(perYear).reduce((sum, y) => sum + y.totalCommitContributions, 0),
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((sum, r) => sum + r.stargazerCount, 0),
  repos: repoCount,
  followers: user.followers.totalCount,
  languages,
  totalContributions: calendar.totalContributions,
  days: calendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS.indexOf(d.contributionLevel) })),
};

fs.mkdirSync(new URL('data/', here), { recursive: true });
fs.writeFileSync(new URL('data/github.json', here), JSON.stringify(out, null, 2));
console.log(`Saved profile/data/github.json: ${out.commits} commits, ${out.repos} repos, ${out.days.length} days.`);
