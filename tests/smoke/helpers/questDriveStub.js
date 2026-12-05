// Tiny Overpass/imagery/elevation fixture so the satellite drive loads offline.

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const LAT = 41.655;
const LON = -88.43;

function buildFixture() {
  const elements = [];
  let id = 1;
  const nodes = [];

  const addNode = (lat, lon) => {
    const node = { type: 'node', id: id++, lat, lon };
    elements.push(node);
    nodes.push(node);
    return node;
  };

  const addWay = (tags, list) => {
    elements.push({ type: 'way', id: id++, nodes: list.map((node) => node.id), tags });
  };

  // Two crossing residential streets, each 400 m long.
  const span = 0.0018;
  const main = [];
  for (let step = 0; step <= 8; step += 1) {
    main.push(addNode(LAT, LON - span + (step * (2 * span)) / 8));
  }
  addWay({ highway: 'residential', lanes: '2', name: 'Main Street', surface: 'asphalt' }, main);

  const cross = [];
  for (let step = 0; step <= 8; step += 1) {
    cross.push(addNode(LAT - span + (step * (2 * span)) / 8, LON));
  }
  addWay({ highway: 'tertiary', lanes: '2', name: 'Oak Lane' }, cross);

  // One named building so the storefront-sign path runs.
  const half = 0.00028;
  const corners = [
    addNode(LAT + 0.0009 - half, LON + 0.0009 - half),
    addNode(LAT + 0.0009 - half, LON + 0.0009 + half),
    addNode(LAT + 0.0009 + half, LON + 0.0009 + half),
    addNode(LAT + 0.0009 + half, LON + 0.0009 - half),
  ];
  addWay({ building: 'yes', name: 'Test Cafe', 'building:levels': '2' }, corners);

  return { version: 0.6, elements };
}

export async function stubNetwork(page) {
  const fixture = JSON.stringify(buildFixture());
  await page.route('**/api/interpreter', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: fixture,
  }));
  await page.route('**/World_Imagery/MapServer/tile/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body: PIXEL_PNG,
  }));
  await page.route('**/elevation-tiles-prod/terrarium/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body: PIXEL_PNG,
  }));
}
