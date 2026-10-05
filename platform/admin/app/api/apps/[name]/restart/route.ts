const CORE_URL =
  process.env.PLESKITO_CORE_URL ??
  "http://pleskito-core:4000";


export async function POST(
  request: Request,
  context: {
    params: Promise<{ name: string }>
  }
) {

  const { name } = await context.params;

  const response =
    await fetch(
      `${CORE_URL}/apps/${name}/restart`,
      {
        method: "POST"
      }
    );

  const data = await response.json();

  return Response.json(data, {
    status: response.status
  });
}
