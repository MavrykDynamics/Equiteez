import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteError,
} from "@remix-run/react";
import { json, LinksFunction, LoaderFunctionArgs } from "@remix-run/node";
// providers

// global styles
import stylesheet from "~/styles/index.css?url";
import marqueeStylesheet from "~/styles/marquee.css?url";
import rainbowKitStylesheet from "@rainbow-me/rainbowkit/styles.css?url";
import "react-datepicker/dist/react-datepicker.css";

// providers
import { AppProvider } from "./providers/AppProvider/AppProvider";
import { WalletProvider } from "./providers/WalletProvider/wallet.provider";
import { UserProvider } from "./providers/UserProvider/user.provider";
import { TransactionsProvider } from "./providers/TransactionsProvider/TransactionsProvider";
import { RTransactionWidgetHost } from "./providers/TransactionsProvider/components/RTransactionWidget/RTransactionWidgetHost";
import { TransactionWidgetProvider } from "./providers/TransactionsProvider/TransactionWidgetProvider";
import { EthereumProvider } from "./providers/EthereumProvider/ethereum.provider";
import { IntentWalletsProvider } from "./providers/IntentWalletsProvider/IntentWalletsProvider";
import { AuthProvider } from "./providers/AuthProvider/auth.provider";
import { TokensProvider } from "./providers/TokensProvider/tokens.provider";
import { PopupProvider } from "./providers/PopupProvider/popup.provider";
import { ConnectWalletModalProvider } from "./templates/ConnectWalletModal/connectWalletModal.context";
import { CurrencyProvider } from "./providers/CurrencyProvider/currency.provider";
import {
  fetchTokensData,
  fetchTokensMetadata,
} from "./providers/TokensProvider/utils/fetchTokensdata";
import { useDataFromLoader } from "./hooks/useDataFromLoader";
import ToasterProvider from "./providers/ToasterProvider/toaster.provider";
import { ApolloProvider } from "./providers/ApolloProvider/apollo.provider";
import { ToasterMessages } from "./providers/ToasterProvider/components/ToasterMessages";
import { ErrorPageTemp } from "./templates/ErrorPageTemp/ErrorPageTemp";
import {
  errorDescDefaultText,
  errorDescDefaultTextWhenError,
  errorHeaderDefaultText,
  errorHeaderDefaultTextWhenError,
} from "./providers/ToasterProvider/toaster.provider.const";
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AssetsProvider } from "~/providers/AssetsProvider/assets.provider";
import PageLayout from "~/layouts/PageLayout/Pagelayout";
import { NotificationsProvider } from "~/providers/NotificationsProvider/NotificationsProvider";
import { NotificationsProviderListeners } from "~/providers/NotificationsProvider/listeners/NotificationsProviderListeners";

export const links: LinksFunction = () => [
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "icon", href: "/favicon.ico" },
  { rel: "apple-touch-icon", href: "/logo-96.png" },
  { rel: "preload", as: "style", href: stylesheet },
  { rel: "stylesheet", href: stylesheet },
  { rel: "preload", as: "style", href: marqueeStylesheet },
  { rel: "stylesheet", href: marqueeStylesheet },
  // RainbowKit (EVM wallet modal); rules are scoped to its [data-rk] roots.
  { rel: "stylesheet", href: rainbowKitStylesheet },
];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false, // default: true
    },
  },
});

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const userAgent = request.headers.get("user-agent") || "";

  // Simple regex to detect mobile devices
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(userAgent);

  const tokens = await fetchTokensData();

  const [tokensMetadata] = await Promise.all([
    fetchTokensMetadata(tokens),
    // fetchUsdToTokenRates(),
  ]);

  return json({
    tokens,
    tokensMetadata,
    usdToToken: {},
    isMobile,
    fiatToTezos: {},
    gaTrackingId: process.env.GA_TRACKING_ID,
  });
};

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    gaTrackingId,
    tokens = [],
    tokensMetadata = {},
    fiatToTezos = {},
    usdToToken = {},
    // isMobile = false,
  } = useDataFromLoader<typeof loader>() ?? {};

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && gaTrackingId) {
      addGtmScript(gaTrackingId);
    }
  }, [gaTrackingId]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      addContentsquareScript();
    }
  }, []);

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>

      <body>
        {process.env.NODE_ENV === "production" && gaTrackingId && (
          <>
            {/* Google Tag Manager (noscript) */}
            <noscript>
              {/* eslint-disable-next-line jsx-a11y/iframe-has-title */}
              <iframe
                src={`https://www.googletagmanager.com/ns.html?id=${gaTrackingId}`}
                height="0"
                width="0"
                style={{ display: "none", visibility: "hidden" }}
              />
            </noscript>
            {/* End Google Tag Manager */}
          </>
        )}

        <div id="root">
          <ToasterProvider
            maintance={process.env.REACT_APP_MAINTANCE_MODE === "on"}
          >
            <QueryClientProvider client={queryClient}>
              <AppProvider>
                <ApolloProvider>
                  <WalletProvider>
                    <AuthProvider>
                      <CurrencyProvider
                        fiatToTezos={fiatToTezos}
                        usdToToken={usdToToken}
                      >
                        <TokensProvider
                          initialTokens={tokens}
                          initialTokensMetadata={tokensMetadata}
                        >
                          <AssetsProvider>
                            <UserProvider>
                              <NotificationsProvider>
                                <NotificationsProviderListeners />
                                <TransactionsProvider>
                                  <EthereumProvider>
                                    <IntentWalletsProvider>
                                      <TransactionWidgetProvider>
                                        <RTransactionWidgetHost />
                                        <PopupProvider>
                                          <ConnectWalletModalProvider>
                                            <PageLayout
                                              includeContainer={false}
                                            >
                                              {children}
                                            </PageLayout>
                                          </ConnectWalletModalProvider>
                                        </PopupProvider>
                                      </TransactionWidgetProvider>
                                    </IntentWalletsProvider>
                                  </EthereumProvider>
                                </TransactionsProvider>
                              </NotificationsProvider>
                            </UserProvider>
                          </AssetsProvider>
                        </TokensProvider>
                      </CurrencyProvider>
                    </AuthProvider>
                  </WalletProvider>
                </ApolloProvider>
              </AppProvider>
            </QueryClientProvider>
            <ToasterMessages />
          </ToasterProvider>
          <ScrollRestoration />
          <Scripts />
        </div>
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <Outlet />
    </>
  );
}

/** catch server errors ************************** */
export function ErrorBoundary() {
  const error = useRouteError();

  if (isRouteErrorResponse(error)) {
    return (
      <ErrorPageTemp
        headerText={errorHeaderDefaultText}
        descText={errorDescDefaultText}
        type="router"
      />
    );
  }

  return (
    <ErrorPageTemp
      headerText={errorHeaderDefaultTextWhenError}
      descText={errorDescDefaultTextWhenError}
      type="fatal"
    />
  );
}

/**
 * Contentsquare (Hotjar) user behavior analytics.
 * Injected after hydration: the script mutates <head>, and rendering it
 * in JSX makes the server HTML mismatch the client on hydrate.
 */
const CONTENTSQUARE_SRC = "https://t.contentsquare.net/uxa/35ecac218d256.js";

function addContentsquareScript() {
  if (document.querySelector(`script[src="${CONTENTSQUARE_SRC}"]`)) {
    return;
  }

  const script = document.createElement("script");
  script.src = CONTENTSQUARE_SRC;
  script.async = true;
  document.head.appendChild(script);
}

/**
 * GTAG configuration to avoid hydration errors *********************
 */
let gtmScriptAdded = false;

declare global {
  interface Window {
    [key: string]: object[];
  }
}

function addGtmScript(GTM_ID: string | undefined) {
  if (!GTM_ID || gtmScriptAdded) {
    return;
  }

  (function (w, d, s, l, i) {
    w[l] = w[l] || [];

    function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w[l].push(arguments);
    }

    w.gtag = gtag;
    // @ts-expect-error // it uses arguments in general (see above gtag fn)
    gtag("js", new Date());

    if (!gtmScriptAdded) {
      // Ensure the script is not loaded multiple times
      const f = d.getElementsByTagName(s)[0];
      const j = d.createElement(s);
      const dl = l !== "dataLayer" ? "&l=" + l : "";
      // @ts-expect-error //it is script tag
      j.async = true;
      // @ts-expect-error //it is script tag
      j.src = "https://www.googletagmanager.com/gtm.js?id=" + i + dl;
      f.parentNode?.insertBefore(j, f);
    }
  })(window, document, "script", "dataLayer", GTM_ID);

  // @ts-expect-error // it uses arguments in general (see above gtag fn)
  gtag("config", GTM_ID, {
    page_path: window.location.pathname,
  });

  gtmScriptAdded = true;
}
