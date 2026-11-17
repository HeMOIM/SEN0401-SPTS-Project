import { Contract, FetchRequest, JsonRpcProvider } from "ethers";
import abi from "./PolicyAnchor.abi.json";
import type { Config } from "./api";
export async function readAnchor(
  config: Config,
  serviceId: number,
  versionNo: number,
) {
  const connection = new FetchRequest(config.publicRpcUrl);
  connection.timeout = 15000;
  const provider = new JsonRpcProvider(connection);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(config.chainId))
      throw new Error("The RPC network does not match the configured chain.");
    const contract = new Contract(config.contractAddress, abi, provider);
    const anchor: [string, string, bigint] = await contract.getAnchor(
      serviceId,
      versionNo,
    );
    return { docHash: anchor[0], clauseRoot: anchor[1], blockTime: anchor[2] };
  } finally {
    provider.destroy();
  }
}
