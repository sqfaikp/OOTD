// Check the configured launcher with a test account. Block every model endpoint up front.
import { register } from './registration.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:8189';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(8000);
  const blocked = [];
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const allowed = [
      'POST /v1/auth/code',
      'POST /v1/auth/verify',
      'POST /v1/auth/complete',
      'POST /v1/auth/refresh',
      'GET /v1/garments',
      'GET /v1/capabilities',
      'POST /v1/outfits',
    ];
    if (
      url.origin === origin &&
      (!url.pathname.startsWith('/v1/') ||
        url.pathname.startsWith('/v1/library') ||
        allowed.includes(request.method() + ' ' + url.pathname))
    )
      return route.continue();
    blocked.push(url.pathname);
    return route.abort();
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).last().click();
  const visible = (text) => page.getByText(text, { exact: true }).last().waitFor();
  await page.goto(origin);
  await register(page, '139' + String(Date.now()).slice(-8));
  await visible('AI 试穿已启用');
  const picking = page.waitForEvent('filechooser');
  await click('从相册选');
  await (await picking).setFiles('assets/W02.jpg');
  await click('上衣');
  await page.getByLabel('单品名称', { exact: true }).fill('蓝色圆领短袖');
  await click('确认使用');
  await page.screenshot({ path: 'screenshots/ai-selected.png' });
  await click('生成穿搭');
  await click('使用免费规则');
  await visible('试穿第 1 套');
  await visible('主单品 · 发送参考图和描述');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/ai-launcher.png' });
  await click('取消');
  await visible('单品拼图 · 本次未生成试穿图');
  assert.equal(await page.getByTestId('generated-look').count(), 0);
  await click('返回选衣');
  await click('换图');
  const pants = page.waitForEvent('filechooser');
  await click('从相册选');
  await (await pants).setFiles('assets/W03.jpg');
  // Intercept before the server. This scenario must never submit a real photo.
  await page.route(origin + '/v1/garments/identify', (route) =>
    route.fulfill({ status: 502, json: { detail: '后端无法连接模型服务。请求未发出。' } }),
  );
  await click('用 DeepSeek 识别');
  await click('确认上传识别');
  await visible('DeepSeek 识图失败。后端无法连接模型服务。请求未发出。');
  assert.ok(await page.getByRole('button', { name: '确认使用', exact: true }).isDisabled());
  await click('下装');
  await page.getByLabel('单品名称', { exact: true }).fill('迷彩工装裤');
  await click('确认使用');
  await visible('迷彩工装裤');
  const plan = page.waitForRequest(origin + '/v1/outfits');
  await click('生成穿搭');
  await click('使用免费规则');
  assert.equal((await plan).postDataJSON().main.category, 'bottom');
  await visible('试穿第 1 套');
  await visible('主单品 · 发送参考图和描述');
  await click('取消');
  await visible('穿搭要点');
  await visible('突出主图案');
  await page.getByTestId('styling-advice').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/styling.png' });
  await click('新对话');
  await click('试试灰色亨利领针织衫');
  await click('生成穿搭');
  await click('使用免费规则');
  await visible('城市工装');
  await click('用我的衣橱复刻');
  await visible('衣橱中未匹配到鞋履');
  await click('返回原搭配');
  await click('全屏查看穿搭');
  const image = page.getByTestId('fullscreen-look');
  await image.waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => {
    const bounds = document
      .querySelector('[data-testid="fullscreen-look"]')
      ?.getBoundingClientRect();
    return bounds?.width === 1280 && bounds.height === 800;
  });
  await click('关闭全屏');
  await image.waitFor({ state: 'detached' });
  await visible('城市工装');

  // Simulate a failed plan, then a successful one with no inventory. Never forward to a model.
  await click('新对话');
  const input = page.getByLabel('穿搭需求');
  const send = page.getByRole('button', { name: '发送', exact: true });
  const first = '今天25度，上班怎么穿';
  const followup = '从我衣柜里进行选择';
  let plans = 0;
  const chat = [];
  await page.route(origin + '/v1/ai/outfits', async (route) => {
    plans++;
    const query = route.request().postDataJSON().query;
    chat.push(query);
    if (query.intent === 'ask')
      return route.fulfill({ json: { looks: [], reply: '可以，先告诉我场合。' } });
    if (plans === 1)
      return route.fulfill({ status: 502, json: { detail: '测试服务暂时不可用。' } });
    return route.fulfill({
      json: {
        looks: [
          {
            title: '模拟通勤',
            reason: '模拟结果',
            items: [
              { id: 'idea-shirt', category: 'top', name: '浅灰蓝短袖衬衫' },
              { id: 'idea-pants', category: 'bottom', name: '深灰直筒西裤' },
              { id: 'idea-shoes', category: 'footwear', name: '黑色薄底乐福鞋' },
            ],
          },
        ],
      },
    });
  });
  await input.fill(first);
  await input.press('Enter');
  await click('确认使用 DeepSeek');
  const error = page.getByRole('alert');
  await error.waitFor();
  assert.match(await error.innerText(), /测试服务暂时不可用/);
  assert.equal(await input.inputValue(), first);
  assert.equal(plans, 1);
  await send.click();
  await click('确认使用 DeepSeek');
  await visible('模拟通勤');
  assert.equal(await input.inputValue(), '');
  await page.setViewportSize({ width: 390, height: 720 });
  await page.getByRole('button', { name: '修改穿搭', exact: true }).scrollIntoViewIfNeeded();
  const requests = [];
  let resume;
  const release = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route(origin + '/v1/outfits', async (route) => {
    requests.push(route.request().postDataJSON());
    await release;
    return route.continue();
  });
  await input.fill(followup);
  const { x, y, width, height } = await send.boundingBox();
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await visible('已收到，正在整理搭配…');
  assert.ok(await send.isDisabled());
  assert.equal(await input.inputValue(), '');
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  resume();
  await visible(followup);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].mode, 'closet');
  assert.equal(requests[0].owned.length, 4);
  assert.ok(requests[0].text.includes(first) && requests[0].text.includes(followup));
  assert.equal(await page.getByText('灵感建议').count(), 0);
  await page
    .getByText(/衣橱 · W0/)
    .first()
    .waitFor();
  await input.fill('切换到我的衣橱，不要迷彩');
  await input.press('Enter');
  await visible('切换到我的衣橱，不要迷彩');
  assert.equal(requests.length, 2);
  assert.equal(requests[1].noCamo, true);
  const paid = '用 DeepSeek 从我衣柜里选';
  await input.fill(paid);
  await send.click();
  await visible('选择搭配方式');
  await visible('从衣橱搭配');
  await page.getByText(/本轮优先：用 DeepSeek 从我衣柜里选/).waitFor();
  await click('关闭');
  assert.equal(await input.inputValue(), paid);
  assert.equal(requests.length, 2);
  assert.equal(plans, 2);
  await click('新对话');
  const ask = async (message) => {
    await input.fill(message);
    await input.press('Enter');
    await click('确认使用 DeepSeek');
  };
  await ask('你能帮我挑衣服吗？');
  await visible('可以，先告诉我场合。');
  assert.deepEqual(chat.at(-1).history, []);
  await ask('上班，给我生成一套');
  await visible('模拟通勤');
  assert.equal(chat.at(-1).count, 1);
  assert.equal(chat.at(-1).history[0].assistant, '可以，先告诉我场合。');
  await ask('休闲一点');
  await visible('休闲一点');
  assert.equal(chat.at(-1).count, 1);
  assert.match(chat.at(-1).current, /浅灰蓝短袖衬衫/);
  assert.equal(chat.at(-1).history.length, 2);
  await click('查看本次对话上文');
  await visible('你能帮我挑衣服吗？');
  await click('新对话');
  await input.fill('从我衣柜里生成一套');
  await send.click();
  await visible('从我衣柜里生成一套');
  assert.equal(requests.at(-1).count, 1);
  assert.equal(await page.getByRole('button', { name: '下一套' }).count(), 0);
  await click('值得买吗');
  await visible('有多种搭法');
  assert.equal(await page.getByTestId('purchase-option').count(), 2);
  await click('用这组搭配');
  await visible('衣橱试配');
  await input.fill('衣柜里缺什么？');
  await input.press('Enter');
  await visible('鞋履尚未录入');
  await click('确实缺少');
  await visible('建议添置 · 米白低帮帆布鞋');
  await click('我已经有了');
  await visible('目前没有明显缺口，建议先用现有衣物搭配。');
  await click('关闭');
  assert.equal(plans, 5);
  assert.equal(requests.length, 3);
  assert.deepEqual(blocked, []);
  console.log(
    'PASS: launcher, rules, fullscreen, simulated errors, chat tap, Enter, duplicate prevention and wardrobe follow-up. No model traffic.',
  );
} finally {
  await browser.close();
}
