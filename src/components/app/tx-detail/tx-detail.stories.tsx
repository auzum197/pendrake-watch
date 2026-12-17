import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, userEvent, within } from "storybook/test";
import { TX_SAMPLES } from "@/stories/tx-samples";
import { withRouter } from "@/stories/with-router";
import { TxDetail } from "./tx-detail";

const sample = (name: string) => {
  const found = TX_SAMPLES.find((s) => s.name === name);
  if (!found) throw new Error(`no sample named ${name}`);
  return found.tx;
};

const meta = {
  title: "App/TxDetail",
  component: TxDetail,
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-xl py-8">
        <Story />
      </div>
    ),
    withRouter,
  ],
  args: { tx: sample("One payment"), usd: 79.68 },
} satisfies Meta<typeof TxDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePayment: Story = {};
export const ThreePools: Story = {
  args: { tx: sample("Sent to three pools") },
};
export const SixRecipients: Story = { args: { tx: sample("Six recipients") } };
export const Received: Story = { args: { tx: sample("Received") } };
export const ReceivedInTwoPools: Story = {
  args: { tx: sample("Received in two pools") },
};
export const PoolMove: Story = {
  args: { tx: sample("Pool move, unknown input") },
};
export const Shielded: Story = { args: { tx: sample("Shielded") } };
export const ToTransparent: Story = { args: { tx: sample("To transparent") } };
export const NoPrice: Story = { args: { usd: null } };

export const TabsMoveNothing: Story = {
  args: { tx: sample("Pool move, unknown input") },
  play: async ({ canvasElement }) => {
    const notes = await within(canvasElement).findByRole("button", {
      name: "Notes",
    });
    const height = canvasElement.scrollHeight;
    const { top } = notes.getBoundingClientRect();
    await userEvent.click(notes);
    await expect(canvasElement.scrollHeight).toBe(height);
    await expect(notes.getBoundingClientRect().top).toBe(top);
  },
};
