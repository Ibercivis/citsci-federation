/** A descriptor whose every field is there but whose address is blank, for
 *  `tests/candidate.test.ts`. */

const nothing = async (): Promise<void> => undefined;

export default {
  name: "An application",
  base: "  ",
  signInPath: "/login",
  profilePath: "/profile",
  ibercivisOffer: () => undefined,
  arrive: nothing,
  personIdentifier: async () => "",
  pressSignOut: nothing,
};
