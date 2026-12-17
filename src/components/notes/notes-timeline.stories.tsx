import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, userEvent, within } from "storybook/test";
import { withRouter } from "@/stories/with-router";
import { walletNotes } from "@/stories/fixtures";
import { NotesTimeline } from "./notes-timeline";

const meta = {
  component: NotesTimeline,
  decorators: [
    (Story) => (
      <div className="flex h-160 flex-col">
        <Story />
      </div>
    ),
    withRouter,
  ],
  args: { notes: walletNotes },
} satisfies Meta<typeof NotesTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Now: Story = {};
export const Empty: Story = { args: { notes: [] } };

export const KeysStepThroughHistory: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const strip = await canvas.findByRole("slider");
    strip.focus();
    await userEvent.keyboard("{Home}");
    await expect(strip).not.toHaveAttribute("aria-valuenow", "100");
    await userEvent.keyboard("{End}");
    await expect(strip).toHaveAttribute("aria-valuenow", "100");
  },
};
