import { chromium } from 'playwright-core';
import { register } from './registration.mjs';
import assert from 'node:assert/strict';

const testAI = process.argv.includes('--mock-ai');
const endpoint = process.env.EXPO_PUBLIC_API_URL;
assert.match(endpoint, /^http:\/\/127\.0\.0\.1:\d+$/);
let browser, page;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  const operations = new Set();
  const submittedProfiles = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on('response', (r) => {
    const cachedAsset = r.status() === 304 && /^\/(assets|_expo)\//.test(new URL(r.url()).pathname);
    if (!r.ok() && !cachedAsset) errors.push(r.status() + ' ' + r.url());
  });
  page.on('request', (r) => {
    if (r.url().includes('/v1/')) {
      if (r.url().includes('/v1/library')) {
        if (!r.url().includes('/media/') && /base64,|file:\/\//.test(r.postData() || ''))
          errors.push('inline image in library');
        operations.add(r.method() + ' library');
        return;
      }
      if (r.url().endsWith('/v1/try-ons')) submittedProfiles.push(r.postDataJSON().profile);
      else if (/"profile"|"heightCm"|"weightKg"|"bodyType"/.test(r.postData() || ''))
        errors.push('profile sent outside try-on');
      operations.add(r.method() + ' ' + new URL(r.url()).pathname.split('/')[2]);
      const allowed = testAI && /\/v1\/(garments\/identify|try-ons)$/.test(r.url());
      if (/"uri"|file:/.test(r.postData() || '') || (!allowed && r.postData()?.includes('base64,')))
        errors.push('photo data sent');
    }
    if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:')) errors.push(r.url());
  });
  async function pickFiles(label, files) {
    const chooser = page.waitForEvent('filechooser');
    await button(label);
    const picker = await chooser;
    assert.equal(picker.isMultiple(), Array.isArray(files));
    await picker.setFiles(files);
  }
  await page.goto(endpoint);
  const visible = (txt) => page.getByText(txt, { exact: true }).last().waitFor();
  const button = (name) => page.getByRole('button', { name, exact: true }).last().click();
  const tab = (name) => page.getByText(name, { exact: true }).last().click();
  const send = async (msg) => {
    await page.getByLabel('穿搭需求').fill(msg);
    await button('发送');
  };
  const shot = async (name) => {
    await page.waitForTimeout(300);
    await page.screenshot({
      path: 'dist-api/checks/' + name + '.png',
    });
  };
  const touch = await page.context().newCDPSession(page);
  const fullscreen = page.getByTestId('fullscreen-look');
  async function inspectImage(testId, exit, screenshot = false) {
    const original = page.getByTestId(testId).last();
    const src = await original.locator('img').getAttribute('src');
    assert.ok(src);
    await original.tap();
    await fullscreen.waitFor();
    await fullscreen.locator('img').evaluate((img) => img.decode());
    assert.ok((await fullscreen.locator('img').getAttribute('src')) === src, 'same image');
    const bounds = await fullscreen.boundingBox();
    assert.deepEqual(bounds, { x: 0, y: 0, ...page.viewportSize() });
    const fit = () =>
      fullscreen.evaluate((el) => getComputedStyle(el.firstElementChild).backgroundSize);
    assert.equal(await fit(), 'contain');
    if (screenshot) await shot('fullscreen');
    await button('铺满屏幕');
    assert.equal(await fit(), 'cover');
    await button('查看全图');
    assert.equal(await fit(), 'contain');
    if (exit === 'escape') {
      await page.waitForTimeout(350);
      await page.keyboard.press('Escape');
    } else if (exit === 'tap') await fullscreen.tap();
    else await button('关闭全屏');
    await fullscreen.waitFor({ state: 'detached' });
    await original.waitFor();
  }
  async function swipeVersion(right) {
    const start = right ? 62 : 180;
    for (let i = 0; i <= 6; i++) {
      await touch.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: start + (right ? 20 : -20) * i, y: 300 }],
      });
      await page.waitForTimeout(16);
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await register(page);
  await visible('上传一件单品');
  if (testAI) {
    await visible('AI 试穿已启用');
    await tab('我的');
    await button('我的画像');
    const fill = (label, value) => page.getByLabel(label, { exact: true }).fill(value);
    await fill('身高', '169');
    await fill('体重', '68.5');
    await fill('年龄', '17');
    await button('健壮');
    await button('保存画像');
    await visible('年龄请输入 18–120 岁，请填整数。');
    await fill('年龄', '36');
    await shot('profile-editor');
    await button('保存画像');
    await page.getByLabel('年龄', { exact: true }).waitFor({ state: 'detached' });
    await visible('169 cm · 68.5 kg · 健壮 · 36 岁');
    await page.reload();
    await visible('169 cm · 68.5 kg · 健壮 · 36 岁');
    await tab('AI 搭配');
    const picked = page.waitForEvent('filechooser');
    await button('从相册选');
    await (await picked).setFiles('assets/knit.jpg');
    await button('手动填写');
    await visible('请选择单品类别');
    await button('启用 DeepSeek 识别');
    await shot('ai-consent');
    await button('开启自动识别');
    await visible('亨利领，双扣，竖向纹理。');
    assert.equal(await page.getByLabel('单品名称', { exact: true }).inputValue(), '灰色罗纹针织衫');
    await page.getByLabel('单品名称', { exact: true }).fill('修正后的灰色针织衫');
    await button('确认使用');
    await button('生成穿搭');
    await button('关闭');
    await button('生成穿搭');
    await button('确认使用 DeepSeek');
    await visible('试穿第 1 套');
    await button('取消');
    await visible('模拟通勤');
    await visible('穿搭要点');
    await visible('色彩呼应');
    await visible('修正后的灰色针织衫');
    await visible('烟灰色锥形裤');
    await button('收藏这套');
    assert.equal(await page.getByTestId('generated-look').count(), 0);
    await button('AI 试穿当前套');
    await visible('本次发送画像 · 169 cm · 68.5 kg · 健壮 · 36 岁');
    await shot('try-consent');
    await button('确认生成一张');
    await page.getByTestId('generated-look').waitFor();
    await inspectImage('generated-look', 'tap');
    await tab('我的');
    await button('同步数据');
    await visible('已同步');
    const second = await browser.newPage();
    second.setDefaultTimeout(6000);
    await second.goto(endpoint);
    await second.getByLabel('手机号', { exact: true }).fill('13900000240');
    await second.getByLabel('密码', { exact: true }).fill('Closet1234');
    await second.getByRole('button', { name: '登录', exact: true }).click();
    const syncedImage = second.getByTestId('generated-look').locator('img');
    await syncedImage.waitFor({ state: 'attached' });
    assert.ok(
      await syncedImage.evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth > 0;
      }),
    );
    await second.close();
    await tab('AI 搭配');
    await button('下一套');
    await visible('模拟休闲');
    assert.equal(await page.getByTestId('generated-look').count(), 0);
    assert.equal(await page.getByRole('button', { name: '全屏查看穿搭' }).count(), 0);
    await button('上一套');
    await page.getByTestId('generated-look').waitFor();
    const originalRender = await page
      .getByTestId('generated-look')
      .locator('img')
      .getAttribute('src');
    await button('用我的衣橱复刻');
    await visible('待购主单品 · 未入橱');
    await visible('衣橱中未匹配到鞋履');
    await button('采用复刻搭配');
    await visible('衣橱复刻');
    assert.equal(await page.getByTestId('generated-look').count(), 0);
    assert.equal(await page.getByText('试穿第 1 套', { exact: true }).count(), 0);
    await button('查看原搭配');
    await page.getByTestId('generated-look').waitFor();
    assert.ok(
      (await page.getByTestId('generated-look').locator('img').getAttribute('src')) ===
        originalRender,
    );
    await send('为什么选这条裤子？');
    await button('确认使用 DeepSeek');
    await visible('烟灰色和针织衫的灰色相呼应。');
    await page.reload();
    await visible('烟灰色和针织衫的灰色相呼应。');
    await page.getByTestId('generated-look').waitFor();
    assert.equal(await page.getByText('试穿第 1 套').count(), 0);
    await send('刚才说的颜色适合上班吗？');
    await button('确认使用 DeepSeek');
    await visible('烟灰色适合通勤。');
    assert.ok(
      (await page.getByTestId('generated-look').locator('img').getAttribute('src')) ===
        originalRender,
    );
    await shot('chat');
    await button('新对话');
    await tab('我的');
    await button('我的收藏');
    await button('刚才说的颜色适合上班吗？');
    await page.getByTestId('generated-look').waitFor();
    assert.ok(
      (await page.getByTestId('generated-look').locator('img').getAttribute('src')) ===
        originalRender,
    );
    await tab('我的');
    await button('我的画像');
    await fill('年龄', '42');
    await button('保存画像');
    await page.getByLabel('年龄', { exact: true }).waitFor({ state: 'detached' });
    await visible('169 cm · 68.5 kg · 健壮 · 42 岁');
    await tab('AI 搭配');
    await button('按新画像试穿');
    await visible('本次发送画像 · 169 cm · 68.5 kg · 健壮 · 42 岁');
    await button('确认生成一张');
    await page.getByRole('button', { name: '确认生成一张' }).waitFor({ state: 'hidden' });
    await button('修改穿搭');
    await visible('版本 2 · 已采用');
    await button('上一版本');
    await visible('原始版本');
    await button('退出编辑');
    await tab('我的');
    await button('我的画像');
    await button('清除画像');
    await button('确认清除');
    // ProfileEditor closes after the local write, later than the background label changes.
    await page.getByLabel('年龄', { exact: true }).waitFor({ state: 'detached' });
    await visible('设置身高、体重、体型和年龄');
    await page.reload();
    await visible('已同步');
    await visible('设置身高、体重、体型和年龄');
    await tab('AI 搭配');
    await button('按默认模特试穿');
    await visible('默认模特 · 约 25 岁 · 175–180 cm · 匀称');
    await button('取消');
    await button('返回选衣');
    await button('从衣橱搭配');
    await button('确认使用 DeepSeek');
    await visible('试穿第 1 套');
    await button('确认生成一张');
    await page.getByTestId('generated-look').waitFor();
    await visible('衣橱测试');
    await visible('深蓝水洗直筒牛仔裤');
    await button('返回选衣');
    await button('换图');
    const changed = page.waitForEvent('filechooser');
    await button('从相册选');
    const red = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ed152a';
      ctx.fillRect(0, 0, 160, 180);
      return canvas.toDataURL().split(',')[1];
    });
    await (
      await changed
    ).setFiles({ name: 'new.png', mimeType: 'image/png', buffer: Buffer.from(red, 'base64') });
    await page.getByLabel('单品名称', { exact: true }).fill('红色测试上衣');
    await button('确认使用');
    await button('生成穿搭');
    await button('使用免费规则');
    await visible('试穿第 1 套');
    await visible('红色测试上衣');
    assert.equal(await page.getByTestId('generated-look').count(), 0);
    assert.equal(await page.locator('[data-testid^="look-"]').count(), 0);
    await button('确认生成一张');
    const generated = page.getByTestId('generated-look');
    await generated.waitFor();
    const pixel = await generated.evaluate(async (node) => {
      const img = node.querySelector('img') ?? node;
      await img.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(20, 20, 1, 1).data);
    });
    assert.ok(
      pixel[0] > 220 && pixel[1] < 40 && pixel[2] < 65,
      'new photo must reach the provider and return to the display',
    );
    await visible('简约通勤');
    await button('下一套');
    await button('AI 试穿当前套');
    await button('确认生成一张');
    await page.getByTestId('generated-look').waitFor();
    assert.equal(await page.getByText(/本机今日剩余|今日次数已用完/).count(), 0);
    await tab('衣橱');
    await visible('4 件');
    const profile = { heightCm: 169, weightKg: 68.5, age: 36, bodyType: '健壮' };
    await tab('AI 搭配');
    await button('新对话');
    await send('根据杭州明天的天气，从衣橱推荐一套');
    const toggle = page.getByLabel('联网搜索', { exact: true });
    assert.equal(await toggle.isChecked(), true);
    await toggle.click();
    assert.equal(await toggle.isChecked(), false);
    await toggle.click();
    await button('确认使用 DeepSeek');
    await visible('模拟天气搭配');
    await button('查看联网来源');
    await visible('weather.example.org');
    await shot('web-search');
    await page.reload();
    await visible('模拟天气搭配');
    await button('查看联网来源');
    await visible('weather.example.org');
    assert.deepEqual(submittedProfiles, [
      profile,
      { ...profile, age: 42 },
      undefined,
      undefined,
      undefined,
    ]);
    await tab('衣橱');
    await button('添加衣物');
    await pickFiles('批量选图', ['assets/knit.jpg', 'assets/W01.jpg']);
    await visible('批量入橱 · 2 件');
    await visible('本次识别成功 2 / 2，请核对名称和类别。');
    await visible('清单或衣橱中有同类同名衣物，保留会新增一件。');
    const secondDraft = page.getByTestId('draft-2');
    await secondDraft.getByRole('button', { name: '修改类别' }).click();
    await secondDraft.getByRole('button', { name: '下装' }).click();
    await page.getByLabel('第 2 件名称').fill('批量测试长裤');
    await pickFiles('再拍一件', 'assets/W02.jpg');
    await visible('批量入橱 · 3 件');
    await visible('本次识别成功 1 / 1，请核对名称和类别。');
    await secondDraft.getByText('下装', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('第 2 件名称').inputValue(), '批量测试长裤');
    await shot('batch-review');
    // Interrupt the second save. The first item must not be resubmitted.
    const ids = [];
    await page.route('**/v1/garments', (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      ids.push(request.postDataJSON().id);
      return ids.length === 2 ? route.abort() : route.continue();
    });
    await button('确认入橱 3 件');
    await visible('已入橱 1 件，剩余衣物尚未完成，请检查提示。');
    await button('确认入橱 2 件');
    await visible('7 件');
    assert.equal(ids.length, 4);
    assert.equal(ids[1], ids[2]);
    assert.equal(new Set(ids).size, 3);
    await tab('我的');
    await visible('已同步');
    await page.reload();
    await tab('衣橱');
    await visible('批量测试长裤');
    await visible('7 件');
    let attempts = 0;
    await page.route('**/v1/garments/identify', (route) => {
      attempts++;
      return route.abort();
    });
    await button('添加衣物');
    await pickFiles('从相册选', 'assets/W02.jpg');
    await visible('请求中断，服务可能已计费。请核对用量后再决定是否重试。');
    await button('重新识别');
    await button('返回核对');
    await page.getByRole('dialog').getByRole('button', { name: '上衣', exact: true }).click();
    await button('取消');
    await tab('我的');
    await button('关闭衣物自动识别');
    await page.reload();
    await tab('衣橱');
    await button('添加衣物');
    await pickFiles('批量选图', ['assets/W01.jpg']);
    await button('手动填写');
    await visible('第 1 件 · 待分类');
    await button('关闭');
    await button('放弃清单');
    assert.equal(attempts, 1);
    assert.deepEqual(errors, []);
    console.log(
      'PASS: simulated vision, AI plans, wardrobe recreation, persisted chat and rendered favorites, profile editing, consent, version isolation and new upload pixel round-trip',
    );
  } else {
    await visible('后端模拟');
    await shot('home');
    await button('试试灰色亨利领针织衫');
    await visible('从衣橱搭配');
    await button('从衣橱搭配');
    await visible('深蓝水洗直筒牛仔裤');
    await shot('match');
    await inspectImage('look-jeans', 'close', true);
    await swipeVersion(false);
    await visible('浅灰米色水墨迷彩工装裤');
    assert.equal(await fullscreen.count(), 0);
    await swipeVersion(true);
    await visible('深蓝水洗直筒牛仔裤');
    await button('修改穿搭');
    await button('替换下装');
    assert.equal(await page.getByText('推荐', { exact: true }).count(), 0);
    await button('浅灰米色水墨迷彩工装裤');
    await button('预览修改');
    await visible('版本 2');
    await button('取消');
    await visible('深蓝水洗直筒牛仔裤');
    await button('修改穿搭');
    await button('下一版本');
    await visible('浅灰米色水墨迷彩工装裤');
    await button('退出编辑');
    await button('值得买吗');
    await visible('首选 · 深蓝水洗直筒牛仔裤');
    assert.equal(await page.getByTestId('purchase-option').count(), 2);
    await visible('迷彩图案与针织纹理叠加，更抢眼。');
    await shot('purchase');
    await inspectImage('look-jeans', 'tap');
    await button('关闭');
    await button('下一套');
    await visible('浅灰米色水墨迷彩工装裤');
    await send('只给一套，不要迷彩，只搭配一条裤子');
    await visible('深蓝水洗直筒牛仔裤');
    await send('这件值得买吗');
    await visible('先试这一组');
    assert.equal(await page.getByTestId('purchase-option').count(), 1);
    await button('关闭');
    assert.equal(await page.getByText('浅灰米色水墨迷彩工装裤').count(), 0);
    await button('修改穿搭');
    await button('替换下装');
    await page.getByText(/暂无可替换的同类衣物/).waitFor();
    await button('返回编辑');
    await button('取消');
    await button('返回选衣');
    await button('生成穿搭');
    await visible('城市工装');
    await button('下一套');
    await visible('日系休闲');
    await shot('inspiration');
    await button('用我的衣橱复刻');
    await visible('衣橱中未匹配到鞋履');
    await visible('已选衣橱单品 1 件');
    await shot('recreate');
    await button('更换下装');
    await button('暂不使用');
    assert.ok(await page.getByRole('button', { name: '采用复刻搭配' }).isDisabled());
    await button('选择下装');
    await button('浅灰米色水墨迷彩工装裤');
    // The result renders before IndexedDB commits. Wait for the matching library write.
    const recreated = page.waitForResponse(
      (r) =>
        r.url().endsWith('/v1/library') &&
        r.request().method() === 'PUT' &&
        r.ok() &&
        r.request().postData()?.includes('衣橱复刻'),
    );
    await button('采用复刻搭配');
    await recreated;
    await visible('衣橱复刻');
    await visible('浅灰米色水墨迷彩工装裤');
    await page.reload();
    await visible('衣橱复刻');
    await button('查看原搭配');
    await visible('日系休闲');
    await button('水洗蓝牛仔裤');
    await button('复制搜索词');
    await visible('已复制');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /水洗蓝/);
    await button('替换这件');
    await button('黑色直筒西裤');
    await button('替换鞋履');
    await button('银灰运动鞋');
    await button('撤销');
    await visible('米白帆布鞋');
    await button('替换鞋履');
    await button('黑色帆布鞋');
    await visible('已选 2 件待替换单品');
    await page.getByTestId('look-look1').last().waitFor();
    assert.equal(await page.getByText('待预览', { exact: true }).count(), 2);
    await shot('draft');
    await button('预览修改');
    await visible('版本 2');
    await page.getByTestId('look-tailoredBlack').last().waitFor();
    await inspectImage('look-tailoredBlack', 'escape');
    await visible('版本 2');
    await shot('preview');
    await swipeVersion(true);
    await visible('原始版本 · 已采用');
    await visible('米白帆布鞋');
    await swipeVersion(false);
    await visible('版本 2');
    await visible('黑色帆布鞋');
    await button('采用此版本');
    await visible('黑色直筒西裤');
    await visible('日系休闲');
    await button('黑色帆布鞋');
    assert.match(await page.getByLabel('搜索词', { exact: true }).inputValue(), /黑色/);
    await button('关闭');
    await button('上一套');
    await visible('橄榄绿工装裤');
    await button('下一套');
    await button('修改穿搭');
    await visible('版本 2 · 已采用');
    await button('替换下装');
    await button('描述');
    await page.getByLabel('替换单品名称').fill('米白宽松裤');
    await button('加入草稿');
    await button('预览修改');
    await visible('版本 3');
    await page
      .getByText(/单品拼图/)
      .last()
      .waitFor();
    await button('取消');
    await visible('黑色直筒西裤');
    await button('修改穿搭');
    await button('替换鞋履');
    await button('图片');
    const picked = page.waitForEvent('filechooser');
    await button('从相册选');
    await (await picked).setFiles('assets/s3.jpg');
    await page.getByLabel('替换单品名称').fill('试搭跑鞋');
    await button('加入草稿');
    await visible('试搭跑鞋');
    await button('预览修改');
    await visible('版本 4');
    await button('取消');
    await visible('黑色帆布鞋');
    await button('收藏这套');
    await tab('我的');
    await button('我的收藏');
    await visible('日系休闲');
    await button('关闭');
    await tab('衣橱');
    await visible('我的衣橱');
    await shot('wardrobe');
    const search = page.getByLabel('搜索衣橱');
    await search.fill('蓝 牛仔');
    await visible('1 / 4 件');
    await button('上衣');
    await visible('没有匹配的衣物，试试其他关键词或切换类别。');
    await button('全部');
    await button('清空搜索');
    await visible('4 件');
    await button('衣橱缺口分析');
    await page.getByText(/鞋履尚未录入/).waitFor();
    assert.equal(await page.getByText(/建议添置/).count(), 0);
    await button('确实缺少');
    await visible('建议添置 · 米白低帮帆布鞋');
    await shot('gaps');
    await button('复制搜索词');
    await visible('已复制');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /帆布鞋/);
    await button('我已经有了');
    await visible('目前没有明显缺口，建议先用现有衣物搭配。');
    assert.equal(await page.getByText(/建议添置/).count(), 0);
    await button('关闭');
    await button('亮蓝圆领短袖 T 恤');
    await button('用这件搭配');
    await button('从衣橱搭配');
    await visible('深蓝水洗直筒牛仔裤');
    await button('新对话');
    await send('我的衣柜里还缺什么？');
    await visible('已确认有合适的鞋履。补录后才能用于搭配。');
    await button('重新确认鞋履');
    await visible('你已经有合适的鞋履了吗？');
    await button('关闭');
    await send('周末看展，想穿黑色短夹克');
    await visible('黑色短夹克');
    await send('第二套换双运动鞋');
    await visible('银灰运动鞋');
    await visible('简约通勤');
    await button('新对话');
    await send('通勤，生成一套');
    await visible('简约通勤');
    assert.equal(await page.getByRole('button', { name: '下一套' }).count(), 0);
    await send('为什么这么搭？');
    await visible('为什么这么搭？');
    await visible('简约通勤');
    await send('再简洁一点');
    await visible('再简洁一点');
    await visible('简约通勤');
    assert.equal(await page.getByRole('button', { name: '下一套' }).count(), 0);
    await send('改成两套');
    await visible('改成两套');
    await button('下一套');
    assert.ok(await page.getByRole('button', { name: '下一套' }).isDisabled());
    await button('新对话');
    await send('你还记得我刚才说了什么吗？');
    await visible('这是新对话，还没有之前的需求。');
    // The inactive profile tab also has a history entry.
    await page.getByRole('button', { name: '历史对话', exact: true }).first().click();
    await button('改成两套');
    await visible('为什么这么搭？');
    await button('新对话');
    async function photo() {
      const chooser = page.waitForEvent('filechooser');
      await button('从相册选');
      await (await chooser).setFiles('assets/knit.jpg');
      await page.getByLabel('单品名称').fill('测试照片');
    }
    await photo();
    await visible('请选择单品类别');
    assert.ok(await page.getByRole('button', { name: '确认使用', exact: true }).isDisabled());
    await button('上衣');
    await button('确认使用');
    await visible('测试照片');
    await button('修改主单品');
    await button('下装');
    await page.getByLabel('单品名称', { exact: true }).fill('');
    await button('确认使用');
    await visible('我的下装');
    await button('修改主单品');
    await button('上衣');
    await page.getByLabel('单品名称', { exact: true }).fill('测试照片');
    await button('确认使用');
    await visible('预览搭配');
    await visible('当前只能预览搭配，未启用 AI 试穿。');
    await shot('selected');
    await button('换图');
    await photo();
    await button('取消');
    await visible('测试照片');
    await button('从衣橱搭配');
    await visible('深蓝水洗直筒牛仔裤');
    await tab('衣橱');
    await visible('4 件');
    await button('添加衣物');
    await photo();
    await button('鞋履');
    await button('保存到衣橱');
    await visible('5 件');
    await page.reload();
    await visible('测试照片');
    await button('测试照片');
    await button('编辑衣物');
    await page.getByLabel('修改衣物名称').fill('改名后的白鞋');
    await button('保存修改');
    await visible('改名后的白鞋');
    await page.reload();
    await visible('改名后的白鞋');
    await button('改名后的白鞋');
    await button('移出衣橱');
    await button('确认移出衣橱');
    await visible('4 件');
    await page.setViewportSize({ width: 320, height: 640 });
    await tab('AI 搭配');
    await visible('深蓝水洗直筒牛仔裤');
    await button('新对话');
    await button('试试灰色亨利领针织衫');
    await button('生成穿搭');
    await visible('城市工装');
    await button('下一套');
    await visible('日系休闲');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await inspectImage('look-look1', 'tap');
    await visible('日系休闲');
    await button('修改穿搭');
    await button('替换下装');
    await button('黑色直筒西裤');
    await button('预览修改');
    await visible('版本 2');
    await page.getByTestId('look-tailoredWhite').last().waitFor();
    await button('采用此版本');
    await visible('黑色直筒西裤');
    await button('返回选衣');
    await button('从衣橱搭配');
    await visible('深蓝水洗直筒牛仔裤');
    await button('修改穿搭');
    await button('替换下装');
    await button('补录');
    const added = page.waitForEvent('filechooser');
    await button('从相册选');
    await (await added).setFiles('assets/p2.jpg');
    await page.getByLabel('替换单品名称').fill('补录的西裤');
    await button('确认入橱');
    await page.getByRole('dialog').getByRole('button', { name: '补录的西裤', exact: true }).click();
    await button('预览修改');
    await visible('版本 2');
    await button('采用此版本');
    await visible('补录的西裤');
    await tab('衣橱');
    await visible('5 件');
    await visible('补录的西裤');
    await button('添加衣物');
    const another = page.waitForEvent('filechooser');
    await button('从相册选');
    await (await another).setFiles('assets/p0.jpg');
    await visible('确认入橱');
    await page.getByRole('dialog').getByRole('button', { name: '下装', exact: true }).click();
    await page.getByLabel('单品名称', { exact: true }).fill('橄榄绿工装长裤');
    await button('保存到衣橱');
    await visible('6 件');
    await tab('AI 搭配');
    await button('值得买吗');
    await visible('查看更多');
    assert.equal(await page.getByTestId('purchase-option').count(), 2);
    await button('查看更多');
    assert.equal(await page.getByTestId('purchase-option').count(), 4);
    await button('收起');
    assert.equal(await page.getByTestId('purchase-option').count(), 2);
    await page
      .getByTestId('purchase-option')
      .first()
      .getByRole('button', { name: '用这组搭配' })
      .click();
    await visible('衣橱试配');
    await visible('深蓝水洗直筒牛仔裤');
    await tab('衣橱');
    await visible('6 件');
    await button('衣橱缺口分析');
    await button('我已经有了');
    await button('关闭');
    await page.reload();
    await button('衣橱缺口分析');
    await visible('已确认有合适的鞋履。补录后才能用于搭配。');
    await button('关闭');
    await tab('AI 搭配');
    await button('新对话');
    await button('试试灰色亨利领针织衫');
    await button('生成穿搭');
    await button('用我的衣橱复刻');
    await button('补录鞋履');
    await page.getByLabel('衣物名称', { exact: true }).fill('纯白复刻鞋');
    await button('取消');
    await visible('衣橱中未匹配到鞋履');
    await button('补录鞋履');
    await page.getByLabel('衣物名称', { exact: true }).fill('纯白复刻鞋');
    await button('保存到衣橱');
    await visible('已选衣橱单品 2 件');
    await button('采用复刻搭配');
    await visible('衣橱复刻');
    await visible('纯白复刻鞋');
    await tab('衣橱');
    await visible('7 件');
    await button('添加衣物');
    await button('手动录入');
    await page.getByLabel('衣物名称', { exact: true }).fill('浅绿条纹衬衫');
    assert.ok(await page.getByRole('button', { name: '保存到衣橱', exact: true }).isDisabled());
    await page.getByRole('dialog').getByRole('button', { name: '上衣', exact: true }).click();
    await button('保存到衣橱');
    await visible('8 件');
    await page.reload();
    await visible('浅绿条纹衬衫');
    await visible('纯白复刻鞋');
    await visible('8 件');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await tab('我的');
    // The background count updates before the write. The sheet closes after IndexedDB commits.
    const clearAndReload = async (action, count) => {
      const sheetNote = page.getByText('清单可能包含已移出衣橱的单品。');
      await sheetNote.waitFor();
      await button(action);
      await button('确认清空');
      await sheetNote.waitFor({ state: 'detached' });
      await visible(count);
      await page.reload();
      await visible('已同步');
      await visible(count);
    };
    await button('历史对话');
    await clearAndReload('清空历史', '0 条 · 最多 50 条');
    await visible('1 套 · 收藏图长期保留');
    await button('我的收藏');
    await clearAndReload('清空收藏', '0 套 · 收藏图长期保留');
    await visible('0 条 · 最多 50 条');
    await tab('AI 搭配');
    await button('新对话');
    await send('白T，不要外套，只配一条裤子，只给一套');
    await visible('橄榄绿工装裤');
    await visible('白色 T 恤');
    assert.equal(await page.getByText('深棕短靴', { exact: true }).count(), 0);
    await button('新对话');
    await photo();
    await button('上衣');
    await page.getByLabel('单品名称', { exact: true }).fill('试搭针织衫');
    await button('确认使用');
    await button('主单品加入衣橱');
    await button('暂不入橱');
    await tab('衣橱');
    await visible('8 件');
    await tab('AI 搭配');
    await button('预览搭配');
    await button('主单品加入衣橱');
    await button('确认加入衣橱');
    await visible('主单品 · 衣橱');
    await tab('衣橱');
    await visible('9 件');
    await visible('试搭针织衫');
    await button('添加衣物');
    await pickFiles('连续拍照', 'assets/W01.jpg');
    await pickFiles('再拍一件', 'assets/W02.jpg');
    await visible('批量入橱 · 2 件');
    await shot('batch-camera');
    await button('移除第 1 件');
    await visible('批量入橱 · 1 件');
    await button('关闭');
    await button('放弃清单');
    await visible('9 件');
    for (const operation of [
      'POST auth',
      'GET library',
      'PUT library',
      'POST garments',
      'DELETE garments',
      'PUT garments',
      'POST outfits',
    ]) {
      assert.ok(operations.has(operation), operation);
    }

    assert.deepEqual(errors, []);
    console.log(
      'PASS: batch edits, swipe comparison, versions, undo, cancel, adoption, wardrobe recreation, manual entry, search, exclusions, looks, copy, edit, favorite, navigation, text, photo confirmation, cancel, persistence and removal',
    );
  }
} catch (e) {
  if (page) {
    console.log((await page.locator('body').innerText()).slice(-800));
    await page.screenshot({ path: 'dist-api/checks/failure.png' });
  }
  throw e;
} finally {
  await browser?.close();
}
