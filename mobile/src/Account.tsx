import { useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import * as Picker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  changePassword,
  requestClosure,
  dismissWelcome,
  editAccount,
  logout,
  migrate,
  useAuth,
  type Account,
} from './auth';
import { Input, PasswordFields, passwordHint, passwordValid } from './Login';
import { ProfileEditor } from './ProfileEditor';
import { iphonePreview } from './service';
import { Button, Icon, Row, Sheet, Tap, s, soft } from './ui';

export function Avatar({ account, size = 54 }: { account: Account; size?: number }) {
  const style = { width: size, height: size, borderRadius: size / 2, backgroundColor: soft };
  return account.avatar ? (
    <Image accessibilityLabel="头像" source={{ uri: account.avatar }} style={style} />
  ) : (
    <View style={[style, s.center]}>
      <Icon name="user" size={size * 0.5} />
    </View>
  );
}

async function pickAvatar() {
  const result = await Picker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });
  if (result.canceled) return;
  const source = result.assets[0];
  const ctx = ImageManipulator.manipulate(source.uri);
  try {
    const side = Math.min(source.width, source.height);
    ctx.crop({
      originX: Math.floor((source.width - side) / 2),
      originY: Math.floor((source.height - side) / 2),
      width: side,
      height: side,
    });
    ctx.resize({ width: 300, height: 300 });
    const image = await ctx.renderAsync();
    try {
      const data = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.83, base64: true });
      if (!data.base64) throw Error('未读取到头像，请重试。');
      return 'data:image/jpeg;base64,' + data.base64;
    } finally {
      image.release();
    }
  } finally {
    ctx.release();
  }
}

type Panel = 'info' | 'password' | 'logout' | 'import' | 'profile' | 'close';
export function AccountPanel({
  account,
  close,
  welcome = false,
}: {
  account: Account;
  close: () => void;
  welcome?: boolean;
}) {
  const [panel, setPanel] = useState<Panel>('info');
  const [nickname, setNickname] = useState(account.nickname);
  const [avatar, setAvatar] = useState(account.avatar);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  function go(next: Panel) {
    setPanel(next);
    setMessage('');
    setPassword('');
    setConfirm('');
    setCurrent('');
  }
  function back() {
    if (lock.current) return;
    if (panel !== 'info') go('info');
    else if (welcome) go('profile');
    else close();
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请稍后重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!nickname.trim()) throw Error('请填写昵称。');
    if (nickname.trim() !== account.nickname || avatar !== account.avatar)
      await editAccount(nickname.trim(), avatar);
    if (welcome) go('profile');
    else close();
  }
  async function change() {
    if (!current) throw Error('请输入原密码。');
    if (!passwordValid(password)) throw Error(passwordHint);
    if (password !== confirm) throw Error('两次输入的密码不一致。');
    if (password === current) throw Error('新密码不能与原密码相同。');
    await changePassword(current, password);
    go('info');
    setMessage('密码已修改，其他设备需要重新登录。');
  }
  if (panel === 'profile') return <ProfileEditor close={dismissWelcome} onboarding />;
  const title = {
    info: welcome ? '设置个人资料' : '账号设置',
    password: '修改密码',
    logout: '退出登录',
    close: '注销账号',
    import: '导入旧版数据',
  }[panel];
  return (
    <Sheet title={title} close={back}>
      {panel === 'info' && (
        <>
          <Tap
            label="选择头像"
            disabled={busy}
            onPress={() =>
              run(async () => {
                const data = await pickAvatar();
                if (data) setAvatar(data);
              })
            }
            style={{ gap: 8 }}
          >
            <Avatar account={{ ...account, avatar }} size={78} />
            <Text style={s.label}>选择头像</Text>
          </Tap>
          {avatar && (
            <Tap onPress={() => setAvatar(null)} disabled={busy}>
              <Text style={s.muted}>恢复默认头像</Text>
            </Tap>
          )}
          <Text style={s.muted}>登录手机号　{account.phone}</Text>
          <Input
            label="昵称"
            value={nickname}
            editable={!busy}
            onChangeText={setNickname}
            maxLength={24}
          />
          <Text style={s.muted}>保存后，昵称和头像会同步至当前账号。</Text>
          {!welcome && (
            <View style={s.outline}>
              {!iphonePreview && (
                <Row title="修改密码" icon="pencil" onPress={() => go('password')} />
              )}
              {account.canImport && (
                <Row title="导入旧版数据" icon="history" onPress={() => go('import')} />
              )}
              <Row title="退出登录" icon="back" onPress={() => go('logout')} />
              {!iphonePreview && <Row title="注销账号" icon="more" onPress={() => go('close')} />}
            </View>
          )}
        </>
      )}
      {panel === 'password' && (
        <>
          <Input
            label="原密码"
            secret
            value={current}
            onChangeText={setCurrent}
            autoComplete="current-password"
          />
          <PasswordFields {...{ password, confirm, setPassword, setConfirm }} />
          <Text style={s.muted}>修改后其他设备需重新登录。</Text>
        </>
      )}
      {panel === 'close' && (
        <>
          <Text style={s.body}>
            提交后暂停使用，7
            天内可登录撤销。冷静期结束后，账号、衣橱、画像、对话、收藏、回收站及关联图片会从服务端永久删除。
          </Text>
          <Input
            label="当前密码"
            secret
            value={current}
            onChangeText={setCurrent}
            autoComplete="current-password"
          />
        </>
      )}
      {panel === 'logout' && (
        <Text style={s.body}>
          确认退出 {account.phone}？本机记录会保留，其他设备的登录不受影响。
        </Text>
      )}
      {panel === 'import' && (
        <Text style={s.body}>
          将本机旧版衣橱、收藏、画像和历史导入 {account.phone}
          。仅限原浏览器，保留旧记录。已绑定的旧衣橱不能再导入其他账号。
        </Text>
      )}
      {!!message && <Text style={s.notice}>{message}</Text>}
      <View style={s.row}>
        <Button title={welcome ? '跳过' : '取消'} disabled={busy} onPress={back} />
        <Button
          title={
            busy
              ? '请稍候…'
              : panel === 'close'
                ? '确认申请注销'
                : panel === 'info'
                  ? welcome
                    ? '下一步'
                    : '保存资料'
                  : panel === 'password'
                    ? '确认修改'
                    : panel === 'logout'
                      ? '确认退出'
                      : '确认导入'
          }
          black
          disabled={busy}
          onPress={() =>
            run(
              panel === 'close'
                ? () => requestClosure(current)
                : panel === 'info'
                  ? save
                  : panel === 'password'
                    ? change
                    : panel === 'logout'
                      ? logout
                      : async () => {
                          await migrate();
                          go('info');
                          setMessage('旧版数据已导入。');
                        },
            )
          }
        />
      </View>
    </Sheet>
  );
}
