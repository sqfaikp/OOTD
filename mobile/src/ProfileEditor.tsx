import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { bodyTypes, draftFor, measurements, parseProfile } from './profile';
import { saveProfile, useStudio } from './store';
import { Button, s, Sheet } from './ui';

export function ProfileEditor({
  close,
  onboarding = false,
}: {
  close: () => void;
  onboarding?: boolean;
}) {
  const profile = useStudio((state) => state.profile);
  const [draft, setDraft] = useState(() => draftFor(profile));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  async function submit() {
    setSaving(true);
    try {
      const next = clearing ? undefined : parseProfile(draft);
      if (await saveProfile(next)) close();
      else setError(useStudio.getState().storageWarning);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet title="我的画像" close={close}>
      <Text style={s.muted}>
        各项选填，保存后随账号同步。确认 AI 试穿时才会把已填信息经后端发送给
        Seedream，用于生成虚拟成年模特。未填写时沿用默认模特。
      </Text>
      {measurements.map(({ key, label, unit, min, max }) => (
        <View key={key} style={s.row}>
          <Text style={[s.label, { width: 44 }]}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            style={[s.field, s.flex]}
            placeholder={min + '–' + max}
            placeholderTextColor="#76767c"
            keyboardType={key === 'age' ? 'number-pad' : 'decimal-pad'}
            value={draft[key] ?? ''}
            editable={!saving && !clearing}
            onChangeText={(text) => {
              setDraft({ ...draft, [key]: text });
              setError('');
            }}
          />
          <Text style={[s.muted, { width: 26 }]}>{unit}</Text>
        </View>
      ))}
      <Text style={s.label}>体型</Text>
      {[bodyTypes.slice(0, 3), bodyTypes.slice(3)].map((row) => (
        <View key={row[0]} style={s.row}>
          {row.map((type) => (
            <Button
              key={type}
              small
              title={type}
              disabled={saving || clearing}
              black={draft.bodyType === type}
              onPress={() =>
                setDraft({ ...draft, bodyType: draft.bodyType === type ? undefined : type })
              }
            />
          ))}
        </View>
      ))}
      <Text style={s.muted}>再次点选可取消。体型和比例仅作视觉参考，试穿图不能用于判断尺码。</Text>
      {clearing && <Text style={s.notice}>清除后恢复默认模特，已保存的试穿图仍会保留。</Text>}
      {!!error && <Text style={s.notice}>{error}</Text>}
      <View style={s.row}>
        {onboarding && <Button title="跳过画像" disabled={saving} onPress={close} />}
        {!!profile && (
          <Button
            title={clearing ? '取消' : '清除画像'}
            disabled={saving}
            onPress={() => {
              setClearing(!clearing);
              setError('');
            }}
          />
        )}
        <Button
          black
          title={clearing ? '确认清除' : '保存画像'}
          disabled={saving}
          onPress={submit}
        />
      </View>
    </Sheet>
  );
}
