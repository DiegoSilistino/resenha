import { describe, expect, it } from "vitest";
import type { Message } from "@resenha/shared";
import { firstUnreadId } from "../src/chat/MessageList.tsx";

const msg = (id: number, authorId = "bia") => ({ id, authorId }) as Message;

describe("linha Novas", () => {
  it("fica na primeira mensagem dos outros depois de onde você leu", () => {
    const items = [msg(1), msg(2), msg(3, "eu"), msg(4), msg(5)];
    expect(firstUnreadId(items, 2, "eu", false)).toBe(4); // a sua (3) não conta como nova
    expect(firstUnreadId(items, 5, "eu", false)).toBeNull();
  });

  it("espera as antigas quando a primeira nova pode estar antes da página carregada", () => {
    const items = [msg(10), msg(11)];
    expect(firstUnreadId(items, 3, "eu", true)).toBeNull();
    expect(firstUnreadId(items, 3, "eu", false)).toBe(10);
  });
});
