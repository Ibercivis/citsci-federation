// A command line written as one, and handed to a process with no shell:
//
//     cmd`docker ${args} up -d --wait ${services}`
//
// The literal text splits on whitespace. An interpolated string is part of
// one argument, spaces and all, and joins the text it touches:
// `apps/${folder}/x` is one argument. An interpolated list is one argument per
// item, and stands apart from the text around it.

export type Value = string | readonly string[];

export function cmd(
  strings: TemplateStringsArray,
  ...values: readonly Value[]
): string[] {
  const args: string[] = [];
  /** The argument being written, while no whitespace has ended it. */
  let open: string | undefined;
  const end = () => {
    if (open !== undefined) args.push(open);
    open = undefined;
  };

  strings.forEach((text, index) => {
    if (index > 0 && Array.isArray(values[index - 1]) && /^\S/.test(text)) {
      throw new Error(`cmd: a list is glued to "${text.split(/\s/)[0]}"`);
    }
    for (const piece of text.split(/(\s+)/)) {
      if (piece === "") continue;
      if (/^\s/.test(piece)) end();
      else open = (open ?? "") + piece;
    }
    if (index === values.length) return;

    const value = values[index]!;
    if (typeof value === "string") {
      open = (open ?? "") + value;
    } else {
      if (open !== undefined)
        throw new Error(`cmd: a list is glued to "${open}"`);
      args.push(...value);
    }
  });
  end();
  return args;
}
