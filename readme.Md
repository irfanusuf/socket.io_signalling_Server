curl -X POST http://localhost:3001/api/classes/create \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Math 101",
    "instructorId": "inst123",
    "instructorName": "John Doe"
  }'