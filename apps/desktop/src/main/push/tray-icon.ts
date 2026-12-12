// The menu bar icon while W4 keeps notifying you after you quit it: the W4 mark as
// a template image (macOS tints it for light and dark menu bars). 22×16 pt, drawn at 2x.
import { nativeImage, type NativeImage } from "electron";

const PNG_2X =
  "iVBORw0KGgoAAAANSUhEUgAAACwAAAAgCAYAAABpRpp6AAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAIsSURBVFiF7ddNiE1hHMfxD3mZJrMwk8YGpWYhNhoLjImFhZRQKGUzG8NCsrOyUFLS7LxtrCwsaCwsZKMxNhRNIyWK0iQZjZeQzGhsnlunx3PvPfd0rknur5665zn/+z3fc87zci+ttNLKf5UB3MDeooA+vMJ7HCnX7Y8MYjbTthWBvI4ga8r3BBuj68zichHQZAQ5Ub6rZZhICPcXgd2JILdKlp2PewnZi40AshmNjgvddY2cTYzVSSzB1iLA/sTdVxvH7diAtpzsPQn2TObzOyxsVLgtAT2cqOvJjPcvWFuH24OvCXbcdjQqDPcjyLVEzYMcNZW041lC7nyir7eI8JkI8iY6vz9xoc81eNcT9XexvCzhnQnQqnBuMd428DqPJ+om0FWmcAd+RaBD4dzpGuPvSsTZhOmoZjojVZowPEnsQivxo4bwB8wL3+8Osz6uOZa5RiHhBVX6R7E+c9yPoTAkqqULm/EQw0E6mxE8zazDnQlGb3jDlYxjqt5NwL4cS9BIeKrZvnNVZn/RNoOTeYS7c8DW4WrUl2etbbQ9zyMML2tALoWaXU0QjNtYXuH46VXaFJaGmkX43kTZjziQlao26YQdbyDRfyqA4Cduh80kzlidn6eduBn1DeJF5vhReCC5sjpxx+OJuoNV3sKKOvxS1+FKxiNg6m9MB75FddtzsJsi3Bdm6Wz4LVstR/EJj6PN4a8LNzP/nDBcyMgOz7VM3mzB7rmWaKWS35ngaXlf+sBEAAAAAElFTkSuQmCC";

export function trayIcon(): NativeImage {
  const image = nativeImage.createFromBuffer(Buffer.from(PNG_2X, "base64"), { scaleFactor: 2 });
  image.setTemplateImage(true);
  return image;
}
