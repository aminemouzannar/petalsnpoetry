import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const rootDirectory = process.cwd();
const imageDirectory = resolve(rootDirectory, 'images');
const port = Number(process.env.PORT || 4173);
const cacheDurationMs = 10 * 60 * 1000;
const publicFiles = new Set(['index.html', 'contact.html', 'instagram-feed.js']);
const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml']
]);

let cachedPosts = null;
let cacheExpiresAt = 0;
let pendingFeedRequest = null;

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(body));
}

async function fetchInstagramPosts() {
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    const error = new Error('Instagram posts are temporarily unavailable.');
    error.statusCode = 503;
    throw error;
  }

  if (cachedPosts && Date.now() < cacheExpiresAt) return cachedPosts;
  if (pendingFeedRequest) return pendingFeedRequest;

  pendingFeedRequest = (async () => {
    const apiUrl = new URL('https://graph.instagram.com/me/media');
    apiUrl.searchParams.set('fields', 'id,caption,media_type,media_url,permalink,timestamp,thumbnail_url,children{media_type,media_url,thumbnail_url}');
    apiUrl.searchParams.set('limit', '9');
    apiUrl.searchParams.set('access_token', accessToken);

    const apiResponse = await fetch(apiUrl);
    if (!apiResponse.ok) {
      const error = new Error(`Instagram API request failed (${apiResponse.status}). Check the token and instagram_business_basic permission.`);
      error.statusCode = 502;
      throw error;
    }

    const payload = await apiResponse.json();
    const posts = (payload.data || []).map((post) => {
      const firstChild = post.media_type === 'CAROUSEL_ALBUM' ? post.children?.data?.[0] : post;
      const imageUrl = firstChild?.media_type === 'VIDEO'
        ? firstChild.thumbnail_url || post.thumbnail_url
        : firstChild?.media_url || firstChild?.thumbnail_url || post.thumbnail_url;

      return {
        id: post.id,
        caption: (post.caption || '').replace(/\s+/g, ' ').trim().slice(0, 180),
        mediaType: post.media_type,
        imageUrl,
        permalink: post.permalink,
        timestamp: post.timestamp
      };
    }).filter((post) => post.imageUrl && post.permalink);

    cachedPosts = posts;
    cacheExpiresAt = Date.now() + cacheDurationMs;
    return posts;
  })();

  try {
    return await pendingFeedRequest;
  } finally {
    pendingFeedRequest = null;
  }
}

const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);

  if (requestUrl.pathname === '/api/instagram') {
    if (request.method !== 'GET') {
      sendJson(response, 405, { error: 'Method not allowed.' });
      return;
    }

    try {
      const posts = await fetchInstagramPosts();
      sendJson(response, 200, { posts });
    } catch (error) {
      sendJson(response, error.statusCode || 502, { error: error.message || 'Instagram feed is unavailable.' });
    }
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405);
    response.end();
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestUrl.pathname);
  } catch {
    response.writeHead(400);
    response.end('Bad request');
    return;
  }

  const requestedFile = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const filePath = resolve(rootDirectory, requestedFile);
  const relativePath = relative(rootDirectory, filePath);
  const isImage = filePath.startsWith(`${imageDirectory}${sep}`);

  if (relativePath.startsWith('..') || isAbsolute(relativePath) || (!publicFiles.has(relativePath) && !isImage)) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }

  try {
    const fileContents = await readFile(filePath);
    response.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Length': fileContents.length,
      'Content-Type': mimeTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(request.method === 'HEAD' ? undefined : fileContents);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});

server.listen(port, () => {
  console.log(`Petals & Poetry is available at http://localhost:${port}`);
});