import axios, { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { rwaApiUrl } from "~/lib/apis/rwa/config";
import { getAuthTokensFromStorage } from "~/providers/AuthProvider/helpers/storage";
import { AuthService } from "~/providers/AuthProvider/helpers/auth.service";

export const refreshUrl = "/auth/refresh";
export const logoutUrl = "/auth/logout";

// A 401 from these is final: refreshing would not help (and a logout must
// not start a new session)
const NO_REFRESH_URLS = [refreshUrl, logoutUrl];

export const rwaApi = axios.create({
  baseURL: new URL("", rwaApiUrl).href,
});

rwaApi.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const { accessToken } = await getAuthTokensFromStorage();

    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }

    return config;
  }
);

rwaApi.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: unknown): Promise<unknown> => {
    const axiosError = error as {
      response?: { status?: number };
      config?: InternalAxiosRequestConfig & {
        _retry?: boolean;
      };
    };

    if (
      axiosError.response?.status === 401 &&
      !NO_REFRESH_URLS.some((url) => axiosError.config?.url?.includes(url)) &&
      !axiosError.config?._retry
    ) {
      const accessToken = await AuthService.refreshAccessToken();
      axiosError.config = axiosError.config ?? ({} as InternalAxiosRequestConfig);
      axiosError.config._retry = true;
      axiosError.config.headers.Authorization = `Bearer ${accessToken}`;

      return Promise.resolve(rwaApi(axiosError.config));
    }

    throw error;
  }
);
