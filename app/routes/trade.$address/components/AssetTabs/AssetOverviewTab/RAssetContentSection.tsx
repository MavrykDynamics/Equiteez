import type { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { RText } from "~/lib/atoms/RTypography/RText";

import styles from "./styles.module.css";

type AssetContentSection = NonNullable<AssetType["profile"]["redemption"]>;

/** One titled text block of the profile (Redemption, Origin); none: nothing */
export function RAssetContentSection({
  section,
}: {
  section: AssetContentSection | undefined;
}) {
  if (!section) return null;

  return (
    <section className={styles.content} aria-label={section.title}>
      <RHeading size="h6" weight="medium">
        {section.title}
      </RHeading>
      <RText
        className={styles.multilineText}
        color="neutral-700"
        size="body-sm"
      >
        {section.description}
      </RText>
    </section>
  );
}
