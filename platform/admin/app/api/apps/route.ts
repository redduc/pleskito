const CORE_URL =
  process.env.PLESKITO_CORE_URL ??
  "http://pleskito-core:4000";


export async function GET() {

  const response =
    await fetch(`${CORE_URL}/apps`, {
      cache: "no-store"
    });

  const data = await response.json();

  return Response.json(
    data,
    {
      status: response.status
    }
  );
}


export async function POST(request: Request) {

  const body = await request.json();

  const response =
    await fetch(`${CORE_URL}/apps`, {

      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify(body)
    });


  const data = await response.json();

  return Response.json(
    data,
    {
      status: response.status
    }
  );
}
