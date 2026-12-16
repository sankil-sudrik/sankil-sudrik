import fs from 'fs';
import path from 'path';

const CONFIG_PATH = path.resolve('profile/config.json');
const DATA_DIR = path.resolve('profile/data');
const DATA_PATH = path.resolve(DATA_DIR, 'github.json');

const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';

const QUERY = `
  query($username: String!) {
    user(login: $username) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              color
            }
          }
        }
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: {field: UPDATED_AT, direction: DESC}) {
        nodes {
          name
          url
          description
          primaryLanguage {
            name
            color
          }
          languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
          stargazerCount
          forkCount
          updatedAt
        }
      }
      pullRequests(first: 100, states: [OPEN, CLOSED, MERGED]) {
        totalCount
      }
      issues(first: 100, states: [OPEN, CLOSED]) {
        totalCount
      }
      followers {
        totalCount
      }
      starredRepositories {
        totalCount
      }
      commitComments(first: 100) {
        totalCount
      }
      repositoriesContributedTo(first: 100, contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY]) {
        totalCount
      }
    }
  }
`;

async function fetchGitHubData() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
  const token = process.env.GITHUB_TOKEN;

  if (!token) {
    console.log('No GITHUB_TOKEN found. Skipping fetch. Using sample data.');
    return null;
  }

  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'github-profile-cards'
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { username: config.username }
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`GitHub API error: ${response.status} ${error}`);
  }

  const result = await response.json();

  if (result.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`);
  }

  return result.data.user;
}

function generateSampleData() {
  return {
    contributionsCollection: {
      contributionCalendar: {
        totalContributions: 1234,
        weeks: Array.from({ length: 52 }, (_, w) => ({
          contributionDays: Array.from({ length: 7 }, (_, d) => {
            const date = new Date();
            date.setDate(date.getDate() - (51 - w) * 7 - (6 - d));
            return {
              date: date.toISOString().split('T')[0],
              contributionCount: Math.floor(Math.random() * 8),
              color: '#ebedf0'
            };
          })
        }))
      }
    },
    repositories: {
      nodes: [
        {
          name: 'cinematic-portfolio',
          url: 'https://github.com/sankil-sudrik/cinematic-portfolio',
          description: 'A cinematic portfolio site with scroll-triggered animations',
          primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
          languages: {
            edges: [
              { size: 15000, node: { name: 'TypeScript', color: '#3178c6' } },
              { size: 5000, node: { name: 'CSS', color: '#563d7c' } },
              { size: 2000, node: { name: 'HTML', color: '#e34c26' } }
            ]
          },
          stargazerCount: 42,
          forkCount: 5,
          updatedAt: '2024-12-15T10:00:00Z'
        },
        {
          name: 'collab-editor',
          url: 'https://github.com/sankil-sudrik/collab-editor',
          description: 'Real-time collaborative code editor with operational transforms',
          primaryLanguage: { name: 'Rust', color: '#dea584' },
          languages: {
            edges: [
              { size: 20000, node: { name: 'Rust', color: '#dea584' } },
              { size: 3000, node: { name: 'JavaScript', color: '#f1e05a' } }
            ]
          },
          stargazerCount: 28,
          forkCount: 3,
          updatedAt: '2024-11-20T10:00:00Z'
        },
        {
          name: 'github-profile-cards',
          url: 'https://github.com/sankil-sudrik/github-profile-cards',
          description: 'Animated SVG cards for GitHub profile README',
          primaryLanguage: { name: 'JavaScript', color: '#f1e05a' },
          languages: {
            edges: [
              { size: 10000, node: { name: 'JavaScript', color: '#f1e05a' } },
              { size: 2000, node: { name: 'CSS', color: '#563d7c' } }
            ]
          },
          stargazerCount: 15,
          forkCount: 2,
          updatedAt: '2024-12-10T10:00:00Z'
        },
        {
          name: 'shader-playground',
          url: 'https://github.com/sankil-sudrik/shader-playground',
          description: 'Interactive WebGL shader playground with live preview',
          primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
          languages: {
            edges: [
              { size: 12000, node: { name: 'TypeScript', color: '#3178c6' } },
              { size: 4000, node: { name: 'GLSL', color: '#333333' } },
              { size: 1500, node: { name: 'HTML', color: '#e34c26' } }
            ]
          },
          stargazerCount: 35,
          forkCount: 4,
          updatedAt: '2024-10-15T10:00:00Z'
        }
      ]
    },
    pullRequests: { totalCount: 156 },
    issues: { totalCount: 89 },
    followers: { totalCount: 123 },
    starredRepositories: { totalCount: 456 },
    commitComments: { totalCount: 234 },
    repositoriesContributedTo: { totalCount: 23 }
  };
}

async function main() {
  try {
    let data = await fetchGitHubData();

    const isSample = !data;
    if (!data) {
      data = generateSampleData();
      data._sample = true;
    } else {
      data._sample = false;
    }

    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
    console.log(`Data saved to ${DATA_PATH}${isSample ? ' (sample data)' : ''}`);
  } catch (error) {
    console.error('Fetch failed:', error.message);
    process.exit(1);
  }
}

main();