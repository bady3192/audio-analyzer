import { expect, test, type Page } from '@playwright/test';
import { chordProgression, encodeWav, SR } from '../fixtures/synth';

const wav = (names: string[], secondsEach: number) => Buffer.from(encodeWav(chordProgression(names, secondsEach), SR));

/** Records every MediaStreamTrack handed out by getUserMedia so the test can check they get stopped. */
async function instrumentGetUserMedia(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __tracks: MediaStreamTrack[] };
    w.__tracks = [];
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await orig(c);
      w.__tracks.push(...s.getTracks());
      return s;
    };
  });
}

test('app shell loads in Ukrainian with PWA manifest', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Аналізатор акордів');
  await expect(page.getByRole('tab', { name: 'Мікрофон' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.webmanifest$/);
  await page.getByRole('tab', { name: 'Аудіофайл' }).click();
  await expect(page.getByText('Оберіть аудіофайл')).toBeVisible();
});

test('microphone starts and stops, releasing all tracks', async ({ page }) => {
  await instrumentGetUserMedia(page);
  await page.goto('./');
  const toggle = page.getByTestId('mic-toggle');
  await toggle.click();
  await expect(page.locator('#panel-mic .status__label')).toHaveText('Аналіз…', { timeout: 10_000 });
  await page.waitForTimeout(1500);
  await toggle.click();
  await expect(page.locator('#panel-mic .status__label')).toHaveText('Очікування');
  const states = await page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map((t) => t.readyState));
  expect(states.length).toBeGreaterThan(0);
  expect(states.every((s) => s === 'ended')).toBe(true);
  // Restart works without hanging.
  await toggle.click();
  await expect(page.locator('#panel-mic .status__label')).toHaveText('Аналіз…', { timeout: 10_000 });
  await toggle.click();
  await expect(page.locator('#panel-mic .status__label')).toHaveText('Очікування');
});

test('audio file is analysed with timeline, key and JSON/CSV export', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Аудіофайл' }).click();
  await page.getByTestId('audio-input').setInputFiles({ name: 'progression.wav', mimeType: 'audio/wav', buffer: wav(['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'], 2) });
  const list = page.locator('#panel-file').getByTestId('segment-list');
  await expect(list).toContainText('Am', { timeout: 30_000 });
  await expect(list).toContainText('G');
  await expect(page.locator('#panel-file').getByTestId('key')).toContainText('C мажор');

  const [json] = await Promise.all([page.waitForEvent('download'), page.locator('#panel-file').getByRole('button', { name: 'Експорт JSON' }).click()]);
  const data = JSON.parse(await streamToString(await json.createReadStream()));
  expect(data.segments.length).toBeGreaterThanOrEqual(8);
  expect(data.segments[0]).toMatchObject({ chord: 'C', start: 0 });
  expect(data.key).toBe('C major');

  const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#panel-file').getByRole('button', { name: 'Експорт CSV' }).click()]);
  expect((await streamToString(await csv.createReadStream())).split('\n')[0]).toBe('start,end,chord,confidence');
});

test('long audio analysis can be cancelled', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Аудіофайл' }).click();
  const names = Array.from({ length: 120 }, (_, i) => ['C', 'G', 'Am', 'F'][i % 4]);
  await page.getByTestId('audio-input').setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: wav(names, 2.5) });
  await page.getByTestId('cancel').click();
  await expect(page.locator('#panel-file .status__label')).toHaveText('Скасовано');
});

test('video panel analyses the media track during playback', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Відео' }).click();
  // A WAV file plays in a <video> element too; good enough to exercise the media-element pipeline.
  await page.getByTestId('video-input').setInputFiles({ name: 'clip.wav', mimeType: 'audio/wav', buffer: wav(['C', 'G', 'C', 'G'], 1.5) });
  await page.getByRole('button', { name: /Відтворити й аналізувати/ }).click();
  const list = page.locator('#panel-video').getByTestId('segment-list');
  await expect(list).toContainText('C', { timeout: 15_000 });
  await expect(list).toContainText('G', { timeout: 15_000 });
});

async function streamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c as Buffer));
  return Buffer.concat(chunks).toString('utf8');
}
