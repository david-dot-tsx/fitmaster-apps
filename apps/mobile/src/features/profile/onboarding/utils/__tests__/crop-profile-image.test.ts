import { beforeEach, describe, expect, it, vi } from "vitest";

import { cropProfileImage } from "@/features/profile/onboarding/utils/crop-profile-image";

const mocks = vi.hoisted(() => ({ manipulateAsync: vi.fn() }));

vi.mock("expo-image-manipulator", () => ({
  manipulateAsync: mocks.manipulateAsync,
  SaveFormat: { JPEG: "jpeg" },
}));
// The real module reads the screen size from react-native; a 300 px viewport keeps the math simple.
vi.mock("@/components/form/form-profile-picture", () => ({
  MODAL_CIRCLE_SIZE: 300,
  AVATAR_SIZE: 256,
}));

const fetchMock = vi.fn();

const picture = (overrides: Partial<Parameters<typeof cropProfileImage>[0]> = {}) => ({
  uri: "file:///photo.jpg",
  originalWidth: 1000,
  originalHeight: 500,
  scale: 1,
  translateX: 0,
  translateY: 0,
  ...overrides,
});

const cropOf = () => mocks.manipulateAsync.mock.calls[0]![1][0].crop;

describe("cropProfileImage", () => {
  beforeEach(() => {
    mocks.manipulateAsync.mockReset();
    mocks.manipulateAsync.mockResolvedValue({ uri: "file:///cropped.jpg" });
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ blob: async () => new Blob(["jpeg-bytes"]) });
    vi.stubGlobal("fetch", fetchMock);
  });

  // 1000x500 in a 300 px square with "cover": coverScale = max(0.3, 0.6) = 0.6,
  // so 300 / 0.6 = 500 source pixels fit across the viewport.

  it("crops the centred square when the picture is not moved", async () => {
    await cropProfileImage(picture());

    expect(cropOf()).toEqual({ originX: 250, originY: 0, width: 500, height: 500 });
  });

  it("follows the pan: moving the image right shows more of its left side", async () => {
    // 60 screen px / 0.6 = 100 source px
    await cropProfileImage(picture({ translateX: 60 }));

    expect(cropOf()).toEqual({ originX: 150, originY: 0, width: 500, height: 500 });
  });

  it("follows the zoom: scale 2 crops half as many source pixels", async () => {
    await cropProfileImage(picture({ scale: 2 }));

    expect(cropOf()).toEqual({ originX: 375, originY: 125, width: 250, height: 250 });
  });

  it("never starts the crop outside the image", async () => {
    await cropProfileImage(picture({ translateX: 600, translateY: 600 }));

    const crop = cropOf();
    expect(crop.originX).toBe(0);
    expect(crop.originY).toBe(0);
    expect(crop.originX + crop.width).toBeLessThanOrEqual(1000);
    expect(crop.originY + crop.height).toBeLessThanOrEqual(500);
  });

  it("resizes to the avatar size and returns a JPEG file", async () => {
    const file = await cropProfileImage(picture());

    expect(mocks.manipulateAsync).toHaveBeenCalledWith(
      "file:///photo.jpg",
      [
        expect.objectContaining({ crop: expect.any(Object) }),
        { resize: { width: 256, height: 256 } },
      ],
      { compress: 0.85, format: "jpeg" },
    );
    expect(fetchMock).toHaveBeenCalledWith("file:///cropped.jpg");
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("profile.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBeGreaterThan(0);
  });
});
