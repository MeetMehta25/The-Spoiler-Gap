module.exports = (request, response) => {
  response.status(501).json({ error: "Not implemented" });
};
