import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { NewAddressDialog } from "./new-address-dialog";

const meta = {
  component: NewAddressDialog,
  args: {
    open: true,
    initialKind: "unified",
    preview: {
      r2: "zu1hjsf3f9edk2v8xq7c0wn5tmz4ra6yp3lgu9s8ej2m6zyap4l",
      r0: "u1mv92sxjx7q2czw0jrf67swkvarlj6wtehyfyf9jgu44y2j2n4p",
      transparent: "t1cVB6GGQkGaKYeAjGyMZ3wrTnvSRrRgyYk",
      tex: "tex1s2rt77ggv6q989lr49rkgzmh5slsksa9khdgte",
    },
    previewing: false,
    onOpenChange: fn(),
    onImport: fn(),
    onCreate: fn(async () => {}),
  },
} satisfies Meta<typeof NewAddressDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const button = (name: string | RegExp) => screen.findByRole("button", { name });

export const Shielded: Story = {
  play: async ({ args }) => {
    await userEvent.click(await button("Create"));
    await expect(args.onCreate).toHaveBeenCalledWith({
      kind: "unified",
      tex: false,
      revision: "r2",
      label: "",
    });
  },
};

export const Loading: Story = {
  args: { preview: null, previewing: true },
  play: async () => {
    await expect(
      await screen.findByRole("status", { name: "Loading the address" }),
    ).toBeInTheDocument();
  },
};

export const WhyNotPostQuantum: Story = {
  args: { initialKind: "transparent" },
  play: async () => {
    await userEvent.click(await button("Why not post-quantum?"));
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Watch-only wallets cannot create post-quantum transparent addresses.",
    );
  },
};

export const ImportInstead: Story = {
  args: { initialKind: "transparent" },
  play: async ({ args }) => {
    await userEvent.click(await button(/^Import post-quantum/));
    await expect(args.onImport).toHaveBeenCalled();
  },
};

export const LegacyAnyway: Story = {
  play: async ({ args }) => {
    await userEvent.click(await button("Transparent"));
    await userEvent.click(await button(/^I understand, use legacy/));
    await waitFor(() =>
      expect(screen.getByLabelText("Address preview")).toHaveTextContent(
        "t1cVB6GGQk…SRrRgyYk",
      ),
    );
    await userEvent.click(await button("Create"));
    await expect(args.onCreate).toHaveBeenCalledWith({
      kind: "transparent",
      tex: false,
      revision: "r2",
      label: "",
    });
  },
};
