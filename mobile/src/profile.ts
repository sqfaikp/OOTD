export const bodyTypes = ['偏瘦', '匀称', '健壮', '微胖', '丰满', '壮实'] as const;
export type Profile = {
  heightCm?: number;
  weightKg?: number;
  bodyType?: (typeof bodyTypes)[number];
  age?: number;
};
export const measurements = [
  { key: 'heightCm', label: '身高', unit: 'cm', min: 80, max: 250 },
  { key: 'weightKg', label: '体重', unit: 'kg', min: 20, max: 350 },
  { key: 'age', label: '年龄', unit: '岁', min: 18, max: 120 },
] as const;

export type ProfileDraft = Partial<Record<keyof Profile, string>>;
export function parseProfile(draft: ProfileDraft): Profile | undefined {
  const result: Profile = {};
  for (const { key, label, unit, min, max } of measurements) {
    const raw = draft[key]?.trim().replace(',', '.');
    if (!raw) continue;
    const n = Number(raw);
    const valid = key === 'age' ? /^\d+$/.test(raw) : /^\d+(\.\d)?$/.test(raw);
    if (!valid || n < min || n > max)
      throw Error(
        label +
          '请输入 ' +
          min +
          '–' +
          max +
          ' ' +
          unit +
          (key === 'age' ? '，请填整数。' : '，最多一位小数。'),
      );
    result[key] = n;
  }
  if (draft.bodyType) {
    const type = bodyTypes.find((x) => x === draft.bodyType);
    if (!type) throw Error('请重新选择体型。');
    result.bodyType = type;
  }
  return Object.keys(result).length ? result : undefined;
}
export function draftFor(profile?: Profile): ProfileDraft {
  return {
    heightCm: profile?.heightCm?.toString(),
    weightKg: profile?.weightKg?.toString(),
    bodyType: profile?.bodyType,
    age: profile?.age?.toString(),
  };
}
export function describeProfile(profile?: Profile) {
  if (!profile) return '';
  return [
    profile.heightCm && profile.heightCm + ' cm',
    profile.weightKg && profile.weightKg + ' kg',
    profile.bodyType,
    profile.age && profile.age + ' 岁',
  ]
    .filter(Boolean)
    .join(' · ');
}
