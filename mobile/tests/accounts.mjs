import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { register } from './registration.mjs';

const origin = process.env.EXPO_PUBLIC_API_URL;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const phone = '13900000241';
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
const text = (name, p = page) => p.getByText(name, { exact: true }).last();
const click = (name, p = page) => p.getByRole('button', { name, exact: true }).last().click();
const fill = (name, value, p = page) => p.getByLabel(name, { exact: true }).fill(value);
const tab = async (name) => text(name).click();
const logout = async () => {
  await click('账号设置');
  await click('退出登录');
  await click('确认退出');
  await text('密码登录').waitFor();
};
const passwordLogin = async (p, password) => {
  await fill('手机号', phone, p);
  await fill('密码', password, p);
  await click('登录', p);
  await text('我的', p).waitFor();
};
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(origin + '/wardrobe');
  await text('密码登录').waitFor();
  assert.equal(await text('我的衣橱').count(), 0);
  await page.screenshot({ path: 'dist-api/checks/login.png' });
  await page.evaluate(async () => {
    const key = Array.from(location.origin, (c) =>
      c.charCodeAt(0).toString(16).padStart(4, '0'),
    ).join('');
    localStorage.setItem('ootd.guest.' + key, 'legacy-' + 'x'.repeat(36));
    localStorage.setItem('ootd.remote.v1.' + location.origin + '.library.v2', 'old');
    const item = { id: 'item-old', category: 'top', name: '旧版白衬衫' };
    const look = {
      id: 'test',
      index: 0,
      query: { text: '工作日', mode: 'free' },
      looks: [{ title: '旧版搭配', items: [item], reason: '旧版' }],
    };
    await new Promise((ok, fail) => {
      const open = indexedDB.open('ootd-library-old', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('library');
      open.onsuccess = () => {
        const tx = open.result.transaction('library', 'readwrite');
        tx.objectStore('library').put(
          JSON.stringify({
            owned: [item],
            history: [look],
            favorites: [look],
            preference: '',
            gapAnswers: {},
            profile: { heightCm: 173 },
          }),
          'index',
        );
        tx.oncomplete = () => {
          open.result.close();
          ok();
        };
        tx.onerror = fail;
      };
    });
  });
  await register(page, phone, false);
  await tab('我的');
  await text('0 套 · 本机保存').waitFor();
  await click('账号设置');
  await fill('昵称', '清风');
  const chooser = page.waitForEvent('filechooser');
  await click('选择头像');
  await (await chooser).setFiles('assets/knit.jpg');
  await text('恢复默认头像').waitFor();
  await click('保存资料');
  await text('清风').waitFor();
  await click('账号设置');
  await click('导入旧版数据');
  await click('确认导入');
  await text('旧版数据已导入。').waitFor();
  await click('取消');
  await page.reload();
  await text('173 cm').waitFor();
  await text('1 套 · 本机保存').waitFor();
  await text('1 条 · 本机保存').waitFor();
  await text('清风').waitFor();
  await page.getByLabel('头像', { exact: true }).waitFor();
  await page.screenshot({ path: 'dist-api/checks/account.png' });
  await tab('衣橱');
  await text('旧版白衬衫').waitFor();
  await tab('我的');
  await logout();
  await page.setViewportSize({ width: 320, height: 640 });
  await register(page, '13900000242', false);
  await tab('我的');
  await text('0 套 · 本机保存').waitFor();
  await text('0 条 · 本机保存').waitFor();
  assert.equal(await text('173 cm').count(), 0);
  await tab('衣橱');
  await text('0 件').waitFor();
  await tab('我的');
  await logout();
  await passwordLogin(page, 'Closet1234');
  await tab('我的');
  await text('173 cm').waitFor();
  const other = await browser.newPage();
  other.setDefaultTimeout(6000);
  await other.goto(origin);
  await passwordLogin(other, 'Closet1234');
  await click('账号设置');
  await click('修改密码');
  await fill('原密码', 'Closet1234');
  await fill('新密码', 'Style6789');
  await fill('确认密码', 'Style6789');
  await click('确认修改');
  await text('密码已修改，其他设备需要重新登录。').waitFor();
  await click('取消');
  await other.reload();
  await text('密码登录', other).waitFor();
  await other.close();
  await page.reload();
  await text('173 cm').waitFor();
  await logout();
  await passwordLogin(page, 'Style6789');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await tab('我的');
  await logout();
  for (const reset of [false, true]) {
    await click(reset ? '忘记密码' : '验证码登录');
    await fill('手机号', reset ? '13900000244' : '13900000243');
    await click('获取验证码');
    const code = (await page.getByTestId('mock-code').innerText()).match(/\d{6}/)[0];
    await fill('验证码', code);
    await click(reset ? '验证手机号' : '登录或注册');
    if (reset) {
      await fill('新密码', 'OnlyLetters');
      await click('重置密码并登录');
      await text('9–15 位，仅限英文字母和数字，且两者都要有').waitFor();
      await fill('新密码', 'Style2027');
      await fill('确认密码', 'Style2027');
      await click('重置密码并登录');
    }
    await tab('我的');
    await text('测试用户').waitFor();
    await logout();
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS: login gate, avatar, nickname, legacy import, account switching, device revocation, SMS, reset and password sign-in',
  );
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-600));
  await page.screenshot({ path: 'dist-api/checks/account-error.png' });
  throw e;
} finally {
  await browser.close();
}
