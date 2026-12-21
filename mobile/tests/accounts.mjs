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
const dismissError = async (message) => {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('alert').waitFor();
  assert.equal(await dialog.getByRole('alert').innerText(), message);
  await dialog.getByRole('button', { name: '知道了' }).click();
  await dialog.waitFor({ state: 'hidden' });
};
const passwordError = '密码格式不正确。9–15 位，仅限英文字母和数字，且两者都要有。';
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
  await fill('手机号', '123');
  await click('登录');
  await dismissError('请输入正确的 11 位中国大陆手机号。');
  await fill('手机号', phone);
  await fill('密码', 'Wrong1234');
  await click('登录');
  await dismissError('手机号或密码错误。');
  assert.equal(await page.getByLabel('手机号', { exact: true }).inputValue(), phone);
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
  await text('0 套 · 收藏图长期保留').waitFor();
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
  await text('1 套 · 收藏图长期保留').waitFor();
  await text('1 条 · 最多 50 条').waitFor();
  await text('清风').waitFor();
  await page.getByLabel('头像', { exact: true }).waitFor();
  await page.screenshot({ path: 'dist-api/checks/account.png' });
  await tab('衣橱');
  await text('旧版白衬衫').waitFor();
  await click('旧版白衬衫');
  await click('移出衣橱');
  await click('确认移出衣橱');
  await text('0 件').waitFor();
  await tab('我的');
  await click('回收站');
  await click('恢复');
  await text('暂无可恢复的记录').waitFor();
  await click('关闭');
  await logout();
  await page.setViewportSize({ width: 320, height: 640 });
  await click('注册新账号');
  await fill('手机号', '139000002421');
  await click('获取验证码');
  await dismissError('请输入正确的 11 位中国大陆手机号。');
  await fill('手机号', '13900000242');
  await click('获取验证码');
  const registrationCode = (await page.getByTestId('mock-code').innerText()).match(/\d{6}/)[0];
  await fill('验证码', '12');
  await click('登录或注册');
  await dismissError('请输入 6 位验证码。');
  await fill('验证码', registrationCode === '000000' ? '000001' : '000000');
  await click('登录或注册');
  await dismissError('验证码错误或已失效，请检查后再试。');
  await fill('验证码', registrationCode);
  await click('登录或注册');
  await fill('新密码', '123456789');
  await click('确认注册');
  await page.getByRole('alert').waitFor();
  await page.waitForTimeout(300);
  const alertBounds = await page.getByRole('alert').boundingBox();
  assert.ok(alertBounds.y > 180 && alertBounds.y < 360);
  await page.screenshot({ path: 'dist-api/checks/password-error.png' });
  await dismissError(passwordError);
  await fill('新密码', 'Closet1234');
  await fill('确认密码', 'Closet1235');
  await click('确认注册');
  await dismissError('两次输入的密码不一致。');
  assert.equal(await page.getByLabel('新密码', { exact: true }).inputValue(), 'Closet1234');
  await fill('确认密码', 'Closet1234');
  await click('确认注册');
  await click('跳过');
  await click('跳过画像');
  await tab('我的');
  await text('0 套 · 收藏图长期保留').waitFor();
  await text('0 条 · 最多 50 条').waitFor();
  assert.equal(await text('173 cm').count(), 0);
  await tab('衣橱');
  await text('0 件').waitFor();
  await tab('我的');
  await click('账号设置');
  await click('注销账号');
  await fill('当前密码', 'Closet1234');
  await click('确认申请注销');
  await text('账号注销申请已提交').waitFor();
  await page.reload();
  await text('账号注销申请已提交').waitFor();
  await click('撤销注销');
  await tab('我的');
  await logout();
  await passwordLogin(page, 'Closet1234');
  await tab('我的');
  await text('173 cm').waitFor();
  const other = await browser.newPage();
  other.setDefaultTimeout(6000);
  await other.goto(origin);
  await passwordLogin(other, 'Closet1234');
  await text('我的', other).click();
  for (const label of ['173 cm', '清风', '1 条 · 最多 50 条', '1 套 · 收藏图长期保留', '已同步'])
    await text(label, other).waitFor();
  await other.waitForFunction(() => !!navigator.serviceWorker.controller);
  await other.context().setOffline(true);
  await text('离线浏览', other).waitFor();
  await other.reload();
  await text('离线浏览', other).waitFor();
  await text('旧版白衬衫', other).waitFor();
  await click('收藏', other);
  await text('工作日', other).waitFor();
  await other.context().setOffline(false);
  await text('我的', other).waitFor();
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
      await dismissError(passwordError);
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
    'PASS: restore, revoke closure, cross-device sync, offline reload, reconnect, login gate, avatar, nickname, legacy import, account switching, device revocation, SMS, reset and password sign-in',
  );
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-600));
  await page.screenshot({ path: 'dist-api/checks/account-error.png' });
  throw e;
} finally {
  await browser.close();
}
