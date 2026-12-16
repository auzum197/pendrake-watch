import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, userEvent, within } from "storybook/test";
import { walletNotes } from "@/stories/fixtures";
import { NotesTimeline } from "./notes-timeline";

const meta = {
  component: NotesTimeline,
  args: { notes: walletNotes },
} satisfies Meta<typeof NotesTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const BeforeTheFirstNote: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("slider").focus();
    await userEvent.keyboard("{Home}");
    await expect(
      canvas.getByText("The wallet held no notes at this point."),
    ).toBeVisible();
  },
};

export const Empty: Story = { args: { notes: [] } };
