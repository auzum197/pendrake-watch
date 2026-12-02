import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { IconArrowRight, IconRefresh } from "@tabler/icons-react";
import { Button } from "./button";

const meta = {
  component: Button,
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "outline",
        "secondary",
        "ghost",
        "destructive",
        "link",
      ],
    },
    size: {
      control: "select",
      options: [
        "default",
        "xs",
        "sm",
        "lg",
        "icon",
        "icon-xs",
        "icon-sm",
        "icon-lg",
      ],
    },
  },
  args: { children: "Send" },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Outline: Story = { args: { variant: "outline" } };
export const Secondary: Story = { args: { variant: "secondary" } };
export const Ghost: Story = { args: { variant: "ghost" } };
export const Destructive: Story = {
  args: { variant: "destructive", children: "Remove wallet" },
};
export const Link: Story = {
  args: { variant: "link", children: "Change Indexer" },
};
export const Small: Story = { args: { size: "sm" } };
export const Disabled: Story = { args: { disabled: true } };

export const Sizes: Story = {
  render: (args) => (
    <div className="flex flex-col items-start gap-3">
      {(["xs", "sm", "default", "lg"] as const).map((size) => (
        <div key={size} className="flex items-center gap-3">
          <Button {...args} size={size} />
          <Button {...args} size={size}>
            <IconRefresh />
            Rescan
          </Button>
          <Button {...args} size={size}>
            Next
            <IconArrowRight />
          </Button>
          <Button {...args} size={size === "default" ? "icon" : `icon-${size}`}>
            <IconRefresh />
          </Button>
        </div>
      ))}
    </div>
  ),
};
