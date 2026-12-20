import assert from 'node:assert/strict';

export async function register(page, phone = '13900000240', samples = true) {
  const click = (name) => page.getByRole('button', { name, exact: true }).last().click();
  const fill = (name, text) => page.getByLabel(name, { exact: true }).fill(text);
  await page.getByText('密码登录', { exact: true }).waitFor();
  assert.equal(await page.getByText('上传一件单品').count(), 0);
  await click('注册新账号');
  await fill('手机号', phone);
  await click('获取验证码');
  const code = (await page.getByTestId('mock-code').innerText()).match(/\d{6}/)[0];
  await fill('验证码', code);
  await click('登录或注册');
  await fill('新密码', 'Closet1234');
  await fill('确认密码', 'Closet1234');
  if (samples) await click('添加测试样品');
  await click('确认注册');
  await click('跳过');
  await click('跳过画像');
}
