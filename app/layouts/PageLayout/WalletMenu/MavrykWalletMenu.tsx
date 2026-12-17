/** Mavryk Wallet (extension): Gas Credits, Portfolio, Change account, Sign out. */
import { useState } from "react";
import { Link } from "@remix-run/react";

import { ROUTES } from "~/consts/routes";
import {
  RCustomDropdown,
  RDropdownBodyContent,
  RDropdownBodyContentItem,
  RDropdownFaceContent,
} from "~/lib/organisms/RCustomDropdown/RCustomDropdown";
import { useUserContext } from "~/providers/UserProvider/user.provider";

import { AddGasCredits } from "~/templates/AddCreditsModal/AddGasCredits";

import styles from "../ConnectWallet.module.css";
import { GasCreditsBlock } from "./GasCreditsBlock";
import { WalletFace } from "./WalletFace";

export function MavrykWalletMenu({ address }: { address: string }) {
  const { changeUser, signOut } = useUserContext();
  const [isOpen, setIsOpen] = useState(false);
  const [isAddingCredits, setIsAddingCredits] = useState(false);

  return (
    <>
      <RCustomDropdown isOpen={isOpen} onOpenChange={setIsOpen}>
        <RDropdownFaceContent className={styles.trigger}>
          <WalletFace address={address} />
        </RDropdownFaceContent>

        <RDropdownBodyContent align="right" className={styles.menu}>
          <GasCreditsBlock
            onAddCredits={() => {
              setIsOpen(false);
              setIsAddingCredits(true);
            }}
          />
          <Link className={styles.profileLink} to={ROUTES.portfolio}>
            Portfolio
          </Link>
          <RDropdownBodyContentItem onClick={() => void changeUser()}>
            Change account
          </RDropdownBodyContentItem>
          <RDropdownBodyContentItem onClick={() => void signOut()}>
            Sign out
          </RDropdownBodyContentItem>
        </RDropdownBodyContent>
      </RCustomDropdown>
      {/* Outside the menu, which closes on clicks in the modal */}
      <AddGasCredits
        isOpen={isAddingCredits}
        onClose={() => setIsAddingCredits(false)}
      />
    </>
  );
}
