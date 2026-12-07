const chineseBrand = {
  wordmark: 'brand/robogala-wordmark.png',
  alt: 'ROBOGALA 群星矩阵',
};

const internationalBrand = {
  wordmark: 'brand/robogala-wordmark-en.png',
  alt: 'ROBOGALA',
};

export function brandAssetsForLocale(locale: string) {
  return /^zh(?:[-_]|$)/i.test(locale) ? chineseBrand : internationalBrand;
}
