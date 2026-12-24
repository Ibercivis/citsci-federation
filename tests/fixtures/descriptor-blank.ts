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
