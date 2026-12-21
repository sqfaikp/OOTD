import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Button, Page, Sheet, Tap, gray, ink, line, s } from './ui';
import { iphonePreview } from './service';
import { finish, login, sendCode, useAuth, verifyCode, type Verified } from './auth';

type Mode = 'password' | 'login' | 'reset';
const phoneValid = (phone: string) => /^1[3-9][0-9]{9}$/.test(phone);
export const passwordHint = '9–15 位，仅限英文字母和数字，且两者都要有';
export const passwordValid = (text: string) =>
  /^[A-Za-z0-9]{9,15}$/.test(text) && /[0-9]/.test(text) && /[a-zA-Z]/.test(text);

export function Input({
  label,
  secret,
  ...props
}: TextInputProps & { label: string; secret?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.row, s.field, { gap: 8 }]}>
        {label === '手机号' && (
          <Text style={[s.label, { borderRightWidth: 1, borderColor: line, paddingRight: 10 }]}>
            +86
          </Text>
        )}
        <TextInput
          accessibilityLabel={label}
          secureTextEntry={secret && !show}
          autoCorrect={false}
          autoCapitalize="none"
          placeholderTextColor="#86868e"
          style={[s.flex, { color: ink, fontSize: 16, minHeight: 52 }]}
          {...props}
        />
        {secret && (
          <Tap
            label={(show ? '隐藏' : '显示') + label}
            onPress={() => setShow(!show)}
            style={{ minHeight: 44 }}
          >
            <Text style={s.muted}>{show ? '隐藏' : '显示'}</Text>
          </Tap>
        )}
      </View>
    </View>
  );
}

export function PasswordFields({
  password,
  confirm,
  setPassword,
  setConfirm,
}: {
  password: string;
  confirm: string;
  setPassword: (value: string) => void;
  setConfirm: (value: string) => void;
}) {
  return (
    <>
      <Input
        label="新密码"
        secret
        value={password}
        onChangeText={setPassword}
        placeholder="请输入新密码"
        autoComplete="new-password"
      />
      <Text style={[s.muted, { marginTop: -10 }]}>{passwordHint}</Text>
      <Input
        label="确认密码"
        secret
        value={confirm}
        onChangeText={setConfirm}
        placeholder="再次输入密码"
        autoComplete="new-password"
      />
    </>
  );
}

export function Login() {
  const [mode, setMode] = useState<Mode>('password');
  const [phone, setPhone] = useState(iphonePreview ? '13900000015' : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [mock, setMock] = useState('');
  const [cooldown, setCooldown] = useState({ phone: '', until: 0 });
  const [now, setNow] = useState(Date.now);
  const [verified, setVerified] = useState<Verified>();
  const [samples, setSamples] = useState(false);
  const [error, setError] = useState(useAuth.getState().error);
  const [info, setInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (error) Keyboard.dismiss();
  }, [error]);
  const seconds =
    cooldown.phone === phone ? Math.max(0, Math.ceil((cooldown.until - now) / 1000)) : 0;
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [seconds, now]);
  const reset = mode === 'reset';
  const action = verified
    ? reset
      ? '重置密码并登录'
      : '确认注册'
    : mode === 'password'
      ? '登录'
      : reset
        ? '验证手机号'
        : '登录或注册';
  function switchTo(next: Mode) {
    setMode(next);
    setError('');
    setPassword('');
    setConfirm('');
    setVerified(undefined);
    setMock('');
    setCode('');
    setSamples(false);
  }
  async function submit(send = false) {
    if (lock.current || error) return;
    if (!phoneValid(phone)) return setError('请输入正确的 11 位中国大陆手机号。');
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (verified) {
        if (!passwordValid(password)) return setError('密码格式不正确。' + passwordHint + '。');
        if (confirm !== password) return setError('两次输入的密码不一致。');
        await finish(phone, verified, password, samples);
      } else if (mode === 'password') {
        if (!password) return setError('请输入密码。');
        await login(phone, password);
      } else if (send) {
        const result = await sendCode(phone, mode);
        setMock(result.mockCode ?? '');
        setCooldown({ phone, until: Date.now() + result.retryAfter * 1000 });
        setNow(Date.now());
        setCode('');
      } else {
        if (!/^[0-9]{6}$/.test(code)) return setError('请输入 6 位验证码。');
        setVerified(await verifyCode(phone, mode, code));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Page>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 34 }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 400,
            alignSelf: 'center',
            paddingHorizontal: 8,
            gap: 18,
          }}
        >
          <View style={{ marginBottom: 15, gap: 7 }}>
            <Text style={{ fontWeight: '900', letterSpacing: -2.5, fontSize: 44, color: ink }}>
              OOTD
            </Text>
            <Text style={[s.body, { color: gray }]}>
              {verified
                ? '手机号已验证 · ' + phone.slice(0, 3) + '****' + phone.slice(-4)
                : reset
                  ? '验证手机号后即可设置新密码'
                  : '登录后，继续你的穿搭'}
            </Text>
          </View>
          {mode !== 'password' && !verified && (
            <Text style={s.muted}>
              本机测试请使用测试号码和独立密码，模拟验证码无法验证号码归属。
            </Text>
          )}
          {iphonePreview ? (
            <Text style={s.notice}>
              iPhone 联调 ·
              请填写电脑窗口的临时密码。仅使用测试图片，退出测试服务后服务端数据会清除。
            </Text>
          ) : verified || reset ? (
            <Text style={s.h1}>{reset ? '找回密码' : '设置登录密码'}</Text>
          ) : (
            <View style={[s.row, { gap: 24, marginBottom: 4 }]}>
              {(['password', 'login'] as const).map((x) => (
                <Tap
                  key={x}
                  disabled={busy}
                  onPress={() => {
                    if (mode !== x) switchTo(x);
                  }}
                  style={{
                    minHeight: 44,
                    borderBottomWidth: 2,
                    borderBottomColor: mode === x ? ink : 'transparent',
                  }}
                >
                  <Text
                    style={[
                      s.h2,
                      {
                        color: mode === x ? ink : gray,
                        fontWeight: mode === x ? '700' : '400',
                        fontSize: 17,
                      },
                    ]}
                  >
                    {x === 'password' ? '密码登录' : '验证码登录'}
                  </Text>
                </Tap>
              ))}
            </View>
          )}
          {verified ? (
            <>
              <PasswordFields {...{ password, confirm, setPassword, setConfirm }} />
              {!reset && (
                <Tap
                  disabled={busy}
                  label="添加测试样品"
                  style={[s.row, { justifyContent: 'flex-start', minHeight: 42 }]}
                  onPress={() => setSamples(!samples)}
                >
                  <View
                    style={[
                      s.center,
                      {
                        width: 20,
                        height: 20,
                        borderWidth: 1,
                        borderRadius: 6,
                        borderColor: gray,
                        backgroundColor: samples ? ink : 'white',
                      },
                    ]}
                  >
                    <Text style={{ color: 'white' }}>{samples ? '✓' : ''}</Text>
                  </View>
                  <Text style={s.body}>在衣橱添加 4 件测试样品（可选）</Text>
                </Tap>
              )}
            </>
          ) : (
            <>
              <Input
                label="手机号"
                editable={!busy && !iphonePreview}
                keyboardType="phone-pad"
                autoComplete="tel"
                placeholder="请输入手机号"
                value={phone}
                onChangeText={(x) => {
                  setPhone(x.trim());
                  setCode('');
                  setMock('');
                }}
              />
              {mode === 'password' ? (
                <Input
                  label="密码"
                  secret
                  editable={!busy}
                  autoComplete="current-password"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="请输入密码"
                  returnKeyType="go"
                  onSubmitEditing={() => submit()}
                />
              ) : (
                <>
                  <View style={[s.row, { alignItems: 'flex-end' }]}>
                    <View style={s.flex}>
                      <Input
                        label="验证码"
                        editable={!busy}
                        keyboardType="number-pad"
                        autoComplete="one-time-code"
                        value={code}
                        onChangeText={setCode}
                        placeholder="6 位验证码"
                        onSubmitEditing={() => submit()}
                      />
                    </View>
                    <Tap
                      label="获取验证码"
                      disabled={busy || seconds > 0}
                      onPress={() => submit(true)}
                      style={[s.outline, { minHeight: 52, minWidth: 100 }]}
                    >
                      <Text style={s.label}>{seconds ? seconds + ' 秒后重发' : '获取验证码'}</Text>
                    </Tap>
                  </View>
                  {!!mock && (
                    <Text testID="mock-code" style={s.notice}>
                      开发模式 · 模拟验证码 {mock}，未发送短信
                    </Text>
                  )}
                  {!reset && <Text style={s.muted}>新手机号验证后，请设置密码完成注册。</Text>}
                </>
              )}
            </>
          )}
          <View style={s.row}>
            <Button
              title={busy ? '请稍候…' : action}
              disabled={busy}
              black
              onPress={() => submit()}
            />
          </View>
          {!iphonePreview && (
            <View style={[s.row, { justifyContent: 'space-between', marginTop: -10 }]}>
              <Tap
                disabled={busy}
                style={{ minHeight: 44 }}
                onPress={() =>
                  switchTo(verified ? mode : mode === 'password' ? 'login' : 'password')
                }
              >
                <Text style={s.label}>
                  {verified ? '重新验证' : mode === 'password' ? '注册新账号' : '返回密码登录'}
                </Text>
              </Tap>
              {!reset && !verified && (
                <Tap disabled={busy} style={{ minHeight: 44 }} onPress={() => switchTo('reset')}>
                  <Text style={[s.body, { color: gray }]}>忘记密码</Text>
                </Tap>
              )}
            </View>
          )}
          <Tap onPress={() => setInfo(true)} style={{ minHeight: 44 }}>
            <Text style={s.muted}>账号与隐私说明</Text>
          </Tap>
        </View>
      </ScrollView>
      {!!error && (
        <Modal transparent animationType="fade" onRequestClose={() => setError('')}>
          <View style={[s.flex, s.center, { backgroundColor: '#0006', padding: 24 }]}>
            <View
              accessibilityViewIsModal
              style={{
                width: '100%',
                maxWidth: 328,
                backgroundColor: 'white',
                borderRadius: 20,
                padding: 22,
                gap: 14,
              }}
            >
              <Text style={[s.h2, { textAlign: 'center' }]}>提示</Text>
              <Text accessibilityRole="alert" style={[s.body, { textAlign: 'center' }]}>
                {error}
              </Text>
              <View style={[s.row, { marginTop: 6 }]}>
                <Button title="知道了" black onPress={() => setError('')} />
              </View>
            </View>
          </View>
        </Modal>
      )}
      {info && (
        <Sheet title="账号与隐私说明" close={() => setInfo(false)}>
          <Text style={s.body}>
            手机号用于注册、登录和找回密码。资料、画像、衣物照片、搭配、收藏和对话按账号同步到 OOTD
            后端，设备保留离线缓存。普通试穿图保存 30 天，收藏图长期保留。
          </Text>
          <Text style={s.body}>
            测试环境使用模拟验证码，不验证真实号码归属。请用测试号码和独立密码，不要填写敏感资料。
          </Text>
        </Sheet>
      )}
    </Page>
  );
}
