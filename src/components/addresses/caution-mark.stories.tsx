import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { Tooltip } from "radix-ui";
import { expect, screen, userEvent, within } from "storybook/test";
import { CautionMark, LEGACY_MESSAGE, SaplingMark } from "./caution-mark";

const meta = {
  component: SaplingMark,
  args: { closesAt: 3_685_000, chainTip: 3_684_998 },
  decorators: [
    (Story) => (
      <Tooltip.Provider delayDuration={0}>
        <Story />
      </Tooltip.Provider>
    ),
  ],
} satisfies Meta<typeof SaplingMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Legacy: StoryObj<typeof CautionMark> = {
  render: () => <CautionMark message={LEGACY_MESSAGE} />,
  play: async ({ canvasElement }) => {
    await userEvent.hover(within(canvasElement).getByRole("img"));
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Legacy address, not post-quantum secure",
    );
  },
};

export const Closing: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.hover(within(canvasElement).getByRole("img"));
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Sapling closes at block 3,685,000",
    );
  },
};

export const Closed: Story = {
  args: { chainTip: 3_684_999 },
  play: async ({ canvasElement }) => {
    await userEvent.hover(within(canvasElement).getByRole("img"));
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Sapling can no longer receive",
    );
  },
};
