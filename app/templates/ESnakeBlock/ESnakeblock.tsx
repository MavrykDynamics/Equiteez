// icons
import { ChangeEvent, FC, FormEvent } from "react";

import styles from "./eSnakeBlock.module.css";
import clsx from "clsx";
import EquiteezLogo from "~/icons/equiteezLogo.svg?react";

const options = [0, 25, 50, 75, 100];
// Mobile (Figma "Trade Mobile · Ticket"): buttons in place of the slider
const buttonOptions = [25, 50, 75, 100];

type ESnakeblockProps = {
  selectedOption: number | null;
  setSelectedOption: (option: number) => void;
  disabled?: boolean;
  size?: "regular" | "large";
  variant?: "brand" | "neutral";
};

const sizeClassname = {
  regular: "size-4",
  large: "size-6",
};

export const ESnakeblock: FC<ESnakeblockProps> = ({
  selectedOption: originalSelectedOption = null,
  setSelectedOption,
  disabled = false,
  size = "regular",
  variant = "brand",
}) => {
  const handleOptionClick = (option: number) => {
    if (!disabled) setSelectedOption(option);
  };
  const handleSliderChange = (
    event: ChangeEvent<HTMLInputElement> | FormEvent<HTMLInputElement>
  ) => {
    if (!disabled) setSelectedOption(Number(event.currentTarget.value));
  };
  const sizeClassnameValue = sizeClassname[size];

  const selectedOption = originalSelectedOption ?? 0;

  return (
    <>
      <div
        className={clsx(
          "flex flex-col w-full",
          styles.slider,
          disabled && "opacity-50 pointer-events-none"
        )}
      >
        <div
          className={clsx(
            "flex w-full h-4 relative",
            size === "large" ? "h-6" : "h-4"
          )}
        >
          <div
            style={{ zIndex: 5 }}
            className={clsx(
              "absolute w-full h-full flex justify-between",
              "transition 0.3s linear"
            )}
          >
            {options.map((option) => (
              <span
                role="presentation"
                key={option}
                className="cursor-pointer relative flex items-center"
                onClick={() => handleOptionClick(option)}
              >
                <div
                  className={clsx(
                    "rounded-full overflow-hidden transition-background 150ms linear",
                    variant === "neutral"
                      ? selectedOption >= option
                        ? styles.neutralPointSelected
                        : styles.neutralPoint
                      : selectedOption >= option
                        ? "bg-[#ED6C18]"
                        : "bg-[#F2F2F2]",
                    sizeClassnameValue
                  )}
                />
                {variant === "brand" && selectedOption === option && (
                  <span className="absolute">
                    <EquiteezLogo />
                  </span>
                )}
              </span>
            ))}
          </div>

          <div
            style={
              { "--percentage": `${selectedOption}%` } as React.CSSProperties
            }
            className="absolute w-full h-full flex items-center z-1"
          >
            <div
              className={clsx(
                styles.progressBar,
                styles.progressPercentage,
                variant === "neutral" && styles.neutralProgress
              )}
            />
          </div>

          <input
            aria-label="Percentage amount"
            className={styles.rangeInput}
            disabled={disabled}
            max={100}
            min={0}
            onChange={handleSliderChange}
            onInput={handleSliderChange}
            step={1}
            type="range"
            value={selectedOption}
          />
        </div>

        <div className="flex w-full justify-between">
          {options.map((option) => (
            <button
              key={option}
              className={clsx(
                "outline-none focus:outline-none",
                size === "regular" ? "text-[10px]  pt-1" : "text-sm pt-[10px]",
                option !== 0 && option !== 100 && "pl-[15px]",
                styles.optionText,
                variant === "neutral" && styles.neutralOptionText
              )}
              onClick={() => handleOptionClick(option)}
            >
              {option}%
            </button>
          ))}
        </div>
      </div>

      {/* The same shares of the balance; the chosen one is black */}
      <div
        aria-label="Percentage amount"
        className={styles.percentButtons}
        role="group"
      >
        {buttonOptions.map((option) => (
          <button
            aria-pressed={originalSelectedOption === option}
            className={clsx(
              styles.percentButton,
              originalSelectedOption === option && styles.percentButtonSelected
            )}
            disabled={disabled}
            key={option}
            onClick={() => handleOptionClick(option)}
            type="button"
          >
            {option}%
          </button>
        ))}
      </div>
    </>
  );
};
