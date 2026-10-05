import "./globals.css";

export const metadata = {
  title: "Pleskito",
  description: "Simple Docker Hosting"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

