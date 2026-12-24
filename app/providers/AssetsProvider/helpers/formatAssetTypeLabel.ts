import { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import { toTitleCase } from "~/lib/utils/toTitleCase";
import { AssetTypeOption } from "~/providers/AssetsProvider/assets.provider.types";

export function getAssetTypeLabelsFromAssets(assets: AssetType[]) {
  return assets.reduce<Record<string, AssetTypeOption>>((types, asset) => {
    const value = asset.profile.asset_type;

    if (value) {
      types[value] = {
        value,
        label: toTitleCase(value),
      };
    }

    return types;
  }, {});
}
