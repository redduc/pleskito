
source secrets/server.env

SERVER="${SERVER_USER}@${SERVER_IP}"

ssh -i secrets/pleskito_vm "$SERVER" \
  'bash -s' < platform/infrastructure/tests/verify-end-platform.sh